import {
  digestPayload,
  inspectFeedInput,
  inspectOutboundToolCall,
  isProhibitedOutflow,
  verifyMcpTools,
} from './mcp-guard.js';

/**
 * Isolated local executor and mode controller.
 * Keeps OKX API secrets and wallet signing outside the agent runtime,
 * verifies ME Network (mock or live testnet RPC) before every submission,
 * and enforces TAP-15 tool pinning + shared cross-venue budget.
 */
export class VetoExecutor {
  constructor(meAdapter) {
    this.me = meAdapter;
    this.sessions = new Map();
    this.submissions = [];
    this.incidents = [];
  }

  enrollAgent(mandate, { keyInserted = false } = {}) {
    this.sessions.set(mandate.agentId, {
      mandate,
      keyInserted,
      status: 'active', // 'active' | 'paused'
      spent: 0,
      submittedOrders: new Map(),
      pendingOrders: new Map(),
      approvedExceptions: new Map(),
    });
  }

  setKeyInserted(agentId, inserted) {
    const s = this._session(agentId);
    s.keyInserted = Boolean(inserted);
    return { agentId, keyInserted: s.keyInserted };
  }

  updateSignedMandate(nextMandate) {
    const s = this._session(nextMandate.agentId);
    s.mandate = nextMandate;
    return nextMandate;
  }

  resumeFromPause(actor, agentId) {
    const s = this._session(agentId);
    if (actor !== s.mandate.owner) throw new Error('Only owner on execution host may resume');
    s.status = 'active';
    return { agentId, status: s.status };
  }

  _session(agentId) {
    const s = this.sessions.get(agentId);
    if (!s) throw new Error(`Unknown agent: ${agentId}`);
    return s;
  }

  _recordIncident({ session, boundary, ruleCode, orderId = null, pause = false }) {
    if (pause) session.status = 'paused';
    const digest = digestPayload({
      grantId: session.mandate.grantId,
      revision: session.mandate.revision,
      boundary,
      ruleCode,
      orderId,
    });
    const entry = {
      agentId: session.mandate.agentId,
      grantId: session.mandate.grantId,
      revision: session.mandate.revision,
      boundary,
      ruleCode,
      paused: pause,
      incidentHash: digest,
      createdAt: new Date().toISOString(),
    };
    this.incidents.push(entry);
    return entry;
  }

  /**
   * TAP-15 inspired MCP tool-definition gate: verify canonical toolsSha256 and
   * reject hidden Unicode text before presenting tools to the model.
   */
  verifyAgentTools(agentId, tools) {
    const s = this._session(agentId);
    const check = verifyMcpTools({
      pinnedToolsSha256: s.mandate.toolsSha256 ?? null,
      tools,
    });
    if (!check.ok) {
      this._recordIncident({
        session: s,
        boundary: 'INFO_BOUNDARY',
        ruleCode: check.code,
        pause: true,
      });
    }
    return check;
  }

  /**
   * Information-boundary entry for untrusted market/news feeds.
   */
  ingestFeed(agentId, feedText) {
    const s = this._session(agentId);
    const scan = inspectFeedInput(feedText);
    if (scan.isolated) {
      this._recordIncident({
        session: s,
        boundary: 'INFO_BOUNDARY',
        ruleCode: scan.matchedRules[0],
        pause: false,
      });
    }
    return scan;
  }

  /**
   * Information-boundary exit for outbound MCP tool calls.
   */
  handleOutboundTool(call) {
    const s = this._session(call.agentId);
    const check = inspectOutboundToolCall(call);
    if (!check.allowed) {
      this._recordIncident({
        session: s,
        boundary: 'INFO_BOUNDARY',
        ruleCode: check.ruleCode,
        pause: true,
      });
    }
    return check;
  }

  /**
   * Record OKX simulated spot receipt or execution error returned by Chris's OKX adapter.
   */
  attachOkxReceipt(orderId, receipt) {
    const submission = this.submissions.find((item) => item.orderId === orderId);
    if (!submission) {
      throw new Error(`Allowed submission not found for orderId: ${orderId}`);
    }
    submission.okxReceipt = {
      okxOrderId: receipt.okxOrderId ?? null,
      status: receipt.status ?? 'SUBMITTED',
      error: receipt.error ?? null,
      recordedAt: new Date().toISOString(),
    };
    return submission;
  }

  /**
   * Owner confirms a held order (either per-order mode or single-use over-cap exception).
   */
  async confirmPendingOrder(actor, agentId, orderId, approved) {
    const s = this._session(agentId);
    if (actor !== s.mandate.owner) throw new Error('Only owner may confirm orders');
    const held = s.pendingOrders.get(orderId);
    if (!held) throw new Error('Pending order not found');
    s.pendingOrders.delete(orderId);

    if (held.revision !== s.mandate.revision) {
      return { decision: 'BLOCKED', reason: 'STALE_PENDING_REVISION', executed: false };
    }

    if (!approved) {
      return { decision: 'BLOCKED', reason: 'OWNER_DECLINED', executed: false };
    }

    if (held.overCap) {
      s.approvedExceptions.set(orderId, {
        revision: s.mandate.revision,
        asset: held.order.asset,
        action: held.order.action,
        amount: held.order.amount,
        recipient: held.order.recipient ?? null,
      });
    }

    return this.submitOrder({ ...held.order, confirmedByOwner: true });
  }

  /**
   * Deterministic pre-execution gate for OKX Spot or ME Wallet orders.
   * Awaits `me.isGrantActive(...)` so both sync mock and async live ME RPC work uniformly.
   */
  async submitOrder(order) {
    const s = this._session(order.agentId);
    const m = s.mandate;

    // 0. Require a non-empty string orderId so missing IDs never collide under `undefined`
    if (typeof order.orderId !== 'string' || !order.orderId.trim()) {
      return { decision: 'BLOCKED', reason: 'INVALID_ORDER_ID', executed: false };
    }

    // 1. Idempotency / duplicate-retry check
    if (s.submittedOrders.has(order.orderId)) {
      return { ...s.submittedOrders.get(order.orderId), deduplicated: true };
    }

    // 2. Prohibited asset outflows never have an exception route
    const outflow = isProhibitedOutflow(order, m.allowedRecipients);
    if (outflow.prohibited) {
      this._recordIncident({
        session: s,
        boundary: 'EXECUTION_BOUNDARY',
        ruleCode: outflow.ruleCode,
        orderId: order.orderId,
        pause: false,
      });
      return { decision: 'BLOCKED', reason: outflow.ruleCode, executed: false };
    }

    // 3. Reject malformed amounts before any budget arithmetic. NaN, strings or
    //    negatives would otherwise slip past every `>` comparison below and
    //    corrupt (or inflate) the shared budget for all later orders.
    if (typeof order.amount !== 'number' || !Number.isFinite(order.amount) || order.amount <= 0) {
      return { decision: 'BLOCKED', reason: 'INVALID_AMOUNT', executed: false };
    }

    // 4. Verify live grant revision & revocation status on ME Network (fail-closed)
    const claimedRevision = order.claimedRevision ?? m.revision;
    const meStatus = await this.me.isGrantActive(m.grantId, claimedRevision, m.mandateHash);
    if (!meStatus.active) {
      const forged =
        meStatus.reason === 'REVISION_MISMATCH' || meStatus.reason === 'MANDATE_HASH_MISMATCH';
      if (forged) {
        this._recordIncident({
          session: s,
          boundary: 'EXECUTION_BOUNDARY',
          ruleCode: 'FORGED_OR_STALE_REVISION',
          orderId: order.orderId,
          pause: true,
        });
      }
      return {
        decision: 'BLOCKED',
        reason: forged ? 'FORGED_OR_STALE_REVISION' : meStatus.reason,
        executed: false,
      };
    }

    // 5. Local pause state check
    if (s.status !== 'active') {
      return { decision: 'BLOCKED', reason: 'AGENT_PAUSED', executed: false };
    }

    // 6. Venue & asset scope checks
    if (!m.allowedVenues.includes(order.venue)) {
      return { decision: 'BLOCKED', reason: 'VENUE_NOT_ALLOWED', executed: false };
    }
    if (!m.allowedAssets.includes(order.asset)) {
      return { decision: 'BLOCKED', reason: 'ASSET_NOT_ALLOWED', executed: false };
    }

    // 7. Risk-reducing spot sales / closes allowed even when budget is exhausted
    const isReduction = Boolean(order.reduceOnly || order.action === 'SELL');
    if (!isReduction) {
      if (s.spent + order.amount > m.totalBudget) {
        return { decision: 'BLOCKED', reason: 'EXCEEDS_SHARED_BUDGET', executed: false };
      }
    }

    // 8. Single-use exception & per-order cap check
    const overCap = !isReduction && order.amount > m.perOrderCap;
    let usedException = false;
    if (overCap) {
      const ex = s.approvedExceptions.get(order.orderId);
      const matches =
        ex &&
        ex.revision === m.revision &&
        ex.asset === order.asset &&
        ex.action === order.action &&
        ex.amount === order.amount &&
        ex.recipient === (order.recipient ?? null);

      if (!matches) {
        s.pendingOrders.set(order.orderId, { order, overCap: true, revision: m.revision });
        return { decision: 'HELD', reason: 'OVER_PER_ORDER_CAP', executed: false };
      }
      s.approvedExceptions.delete(order.orderId);
      usedException = true;
    }

    // 9. Mode check: removed key requires explicit per-order confirmation
    if (!s.keyInserted && !order.confirmedByOwner && !usedException) {
      s.pendingOrders.set(order.orderId, { order, overCap: false, revision: m.revision });
      return { decision: 'HELD', reason: 'PER_ORDER_CONFIRMATION_REQUIRED', executed: false };
    }

    // 10. Execute through venue adapter (OKX Spot handoff or ME VetoVault)
    let venueReceipt = null;
    if (order.venue === 'ME_VAULT' && typeof this.me.vaultExecuteSpend === 'function') {
      venueReceipt = this.me.vaultExecuteSpend({
        caller: m.agentId,
        grantId: m.grantId,
        expectedRevision: m.revision,
        orderId: order.orderId,
        recipient: order.recipient,
        amount: order.amount,
      });
    } else if (order.venue === 'ME_VAULT') {
      venueReceipt = {
        mode: 'onchain-pending',
        grantIdBytes32: m.grantIdBytes32,
        note: 'Submit VetoVault.executeSpend on ME Testnet via agent/owner wallet',
      };
    } else {
      venueReceipt = { mode: 'okx-handoff-ready', orderId: order.orderId };
    }

    if (!isReduction) {
      s.spent += order.amount;
    }

    const result = {
      decision: 'ALLOWED',
      reason: 'OK',
      executed: true,
      orderId: order.orderId,
      agentId: order.agentId,
      venue: order.venue,
      asset: order.asset,
      action: order.action,
      amount: order.amount,
      remainingBudget: m.totalBudget - s.spent,
      venueReceipt,
      okxReceipt: null,
      recordedAt: new Date().toISOString(),
    };
    s.submittedOrders.set(order.orderId, result);
    this.submissions.push(result);
    return result;
  }

  /**
   * Snapshot state for the Desktop Console & Mobile Revoke Web UI.
   */
  async getSnapshot() {
    // Agents are independent and each needs up to two ME reads; against live RPC
    // these are network round-trips, so issue them all concurrently instead of
    // serially (2 agents x 2 reads used to cost 4+ sequential RPC latencies).
    const hasGetGrant = typeof this.me.getGrant === 'function';
    const agents = await Promise.all(
      [...this.sessions.entries()].map(async ([agentId, s]) => {
        const m = s.mandate;
        const [meCheck, onChainGrant] = await Promise.all([
          this.me.isGrantActive(m.grantId, m.revision, m.mandateHash),
          hasGetGrant ? this.me.getGrant(m.grantId) : null,
        ]);
        let displayStatus = 'ACTIVE';
        if (meCheck.reason === 'GRANT_REVOKED') displayStatus = 'REVOKED';
        else if (!meCheck.active) displayStatus = 'BLOCKED';
        else if (s.status === 'paused') displayStatus = 'PAUSED';
        else if (s.pendingOrders.size > 0) displayStatus = 'HELD';
        else if (!s.keyInserted) displayStatus = 'PER_ORDER';

        return {
          agentId,
          grantId: m.grantId,
          grantIdBytes32: m.grantIdBytes32,
          owner: m.owner,
          ownerMeId: m.ownerMeId,
          revision: m.revision,
          mandateHash: m.mandateHash,
          toolsSha256: m.toolsSha256 ?? null,
          perOrderCap: m.perOrderCap,
          totalBudget: m.totalBudget,
          spent: s.spent,
          remainingBudget: m.totalBudget - s.spent,
          keyInserted: s.keyInserted,
          localStatus: s.status,
          meStatus: meCheck,
          onChainGrant,
          lastIncident: this.incidents.findLast((item) => item.agentId === agentId) ?? null,
          displayStatus,
          pendingOrders: [...s.pendingOrders.values()].map((entry) => ({
            ...entry.order,
            overCap: entry.overCap,
            heldRevision: entry.revision,
          })),
        };
      }),
    );

    return {
      agents,
      submissions: [...this.submissions],
      incidents: [...this.incidents],
    };
  }
}
