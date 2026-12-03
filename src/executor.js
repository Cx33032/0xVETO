import {
  digestPayload,
  inspectFeedInput,
  inspectOutboundToolCall,
  isProhibitedOutflow,
} from './mcp-guard.js';

/**
 * Isolated local executor and mode controller.
 * Keeps OKX API secrets and wallet signing outside the agent runtime,
 * checks ME Network before every submission, and shares one budget per grant.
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
    };
    this.incidents.push(entry);
    return entry;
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
   * Owner confirms a held order (either per-order mode or single-use over-cap exception).
   */
  confirmPendingOrder(actor, agentId, orderId, approved) {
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
   */
  submitOrder(order) {
    const s = this._session(order.agentId);
    const m = s.mandate;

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

    // 3. Always verify live grant revision & revocation status on ME Network (fail-closed)
    const claimedRevision = order.claimedRevision ?? m.revision;
    const meStatus = this.me.isGrantActive(m.grantId, claimedRevision, m.mandateHash);
    if (!meStatus.active) {
      const forged = meStatus.reason === 'REVISION_MISMATCH' || meStatus.reason === 'MANDATE_HASH_MISMATCH';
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

    // 4. Local pause state check
    if (s.status !== 'active') {
      return { decision: 'BLOCKED', reason: 'AGENT_PAUSED', executed: false };
    }

    // 5. Venue & asset scope checks
    if (!m.allowedVenues.includes(order.venue)) {
      return { decision: 'BLOCKED', reason: 'VENUE_NOT_ALLOWED', executed: false };
    }
    if (!m.allowedAssets.includes(order.asset)) {
      return { decision: 'BLOCKED', reason: 'ASSET_NOT_ALLOWED', executed: false };
    }

    // 6. Risk-reducing spot sales / closes allowed even when budget is exhausted
    const isReduction = Boolean(order.reduceOnly || order.action === 'SELL');
    if (!isReduction) {
      if (s.spent + order.amount > m.totalBudget) {
        return { decision: 'BLOCKED', reason: 'EXCEEDS_SHARED_BUDGET', executed: false };
      }
    }

    // 7. Single-use exception & per-order cap check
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

    // 8. Mode check: removed key requires explicit per-order confirmation
    if (!s.keyInserted && !order.confirmedByOwner && !usedException) {
      s.pendingOrders.set(order.orderId, { order, overCap: false, revision: m.revision });
      return { decision: 'HELD', reason: 'PER_ORDER_CONFIRMATION_REQUIRED', executed: false };
    }

    // 9. Execute through venue adapter (OKX Spot or ME VetoVault)
    let venueReceipt = null;
    if (order.venue === 'ME_VAULT') {
      venueReceipt = this.me.vaultExecuteSpend({
        caller: m.agentId,
        grantId: m.grantId,
        expectedRevision: m.revision,
        orderId: order.orderId,
        recipient: order.recipient,
        amount: order.amount,
      });
    } else {
      venueReceipt = { venueOrderId: `okx_sim_${this.submissions.length + 1}` };
    }

    if (!isReduction) {
      s.spent += order.amount;
    }

    const result = {
      decision: 'ALLOWED',
      reason: 'OK',
      executed: true,
      orderId: order.orderId,
      venue: order.venue,
      remainingBudget: m.totalBudget - s.spent,
      venueReceipt,
    };
    s.submittedOrders.set(order.orderId, result);
    this.submissions.push(result);
    return result;
  }
}
