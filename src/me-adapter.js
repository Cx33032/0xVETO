/**
 * Simulated ME Network adapter mirroring contracts/VetoMandateRegistry.sol
 * and contracts/VetoVault.sol on Meta Earth Testnet (Chain ID 400 / mechain_400-1).
 *
 * Replace transport methods with meta-earth-js-sdk calls for live testnet runs.
 */
export const ME_TESTNET_CONFIG = Object.freeze({
  cosmosChainId: 'mechain_400-1',
  evmChainId: 400,
  defaultEvmRpcUrl: 'http://118.175.0.249:8545',
  explorerUrl: 'https://www.explorer-testnet.me/',
});

export class MeNetworkAdapter {
  constructor({ now = () => Math.floor(Date.now() / 1000) } = {}) {
    this.now = now;
    this.available = true;
    this.grants = new Map();
    this.vaultBalances = new Map();
    this.vaultSpent = new Map();
    this.vaultAllowlist = new Map();
    this.vaultConsumedOrders = new Map();
    this.vaultExceptions = new Map();
    this.proofs = [];
    this.txCounter = 0;
  }

  _nextTxHash(prefix = '0xme') {
    this.txCounter += 1;
    return `${prefix}_${String(this.txCounter).padStart(4, '0')}`;
  }

  setNetworkAvailable(flag) {
    this.available = Boolean(flag);
  }

  registerGrant(mandate) {
    if (!this.available) throw new Error('ME_NETWORK_UNAVAILABLE');
    if (this.grants.has(mandate.grantId)) {
      throw new Error('Grant already exists');
    }
    this.grants.set(mandate.grantId, {
      owner: mandate.owner,
      ownerMeId: mandate.ownerMeId,
      agentId: mandate.agentId,
      mandateHash: mandate.mandateHash,
      perOrderCap: mandate.perOrderCap,
      totalBudget: mandate.totalBudget,
      expiresAt: mandate.expiresAt ?? 0,
      revision: mandate.revision,
      revoked: false,
    });
    this.vaultBalances.set(mandate.grantId, 0);
    this.vaultSpent.set(mandate.grantId, 0);
    this.vaultAllowlist.set(mandate.grantId, new Set(mandate.allowedRecipients ?? []));
    this.vaultConsumedOrders.set(mandate.grantId, new Set());
    this.vaultExceptions.set(mandate.grantId, new Map());
    return { txHash: this._nextTxHash('0xreg'), revision: mandate.revision };
  }

  updateGrant(actor, mandate) {
    if (!this.available) throw new Error('ME_NETWORK_UNAVAILABLE');
    const current = this.grants.get(mandate.grantId);
    if (!current) throw new Error('Grant does not exist');
    if (current.owner !== actor) throw new Error('Caller is not grant owner');
    if (current.revoked) throw new Error('Grant already revoked');

    this.grants.set(mandate.grantId, {
      ...current,
      mandateHash: mandate.mandateHash,
      perOrderCap: mandate.perOrderCap,
      totalBudget: mandate.totalBudget,
      expiresAt: mandate.expiresAt ?? 0,
      revision: mandate.revision,
    });
    return { txHash: this._nextTxHash('0xupd'), revision: mandate.revision };
  }

  revokeGrant(actor, grantId) {
    if (!this.available) throw new Error('ME_NETWORK_UNAVAILABLE');
    const current = this.grants.get(grantId);
    if (!current) throw new Error('Grant does not exist');
    if (current.owner !== actor) throw new Error('Caller is not grant owner');
    if (current.revoked) throw new Error('Grant already revoked');

    current.revoked = true;
    return { txHash: this._nextTxHash('0xrev'), revision: current.revision, revoked: true };
  }

  isGrantActive(grantId, expectedRevision, expectedMandateHash) {
    if (!this.available) {
      return { active: false, reason: 'ME_NETWORK_UNAVAILABLE' };
    }
    const g = this.grants.get(grantId);
    if (!g) return { active: false, reason: 'GRANT_NOT_FOUND' };
    if (g.revoked) return { active: false, reason: 'GRANT_REVOKED' };
    if (g.expiresAt !== 0 && this.now() > g.expiresAt) {
      return { active: false, reason: 'GRANT_EXPIRED' };
    }
    if (g.revision !== expectedRevision) {
      return { active: false, reason: 'REVISION_MISMATCH' };
    }
    if (expectedMandateHash && g.mandateHash !== expectedMandateHash) {
      return { active: false, reason: 'MANDATE_HASH_MISMATCH' };
    }
    return { active: true, reason: 'OK', grant: { ...g } };
  }

  recordVetoProof({ actor, grantId, revision, incidentHash, boundary, ruleCode }) {
    if (!this.available) throw new Error('ME_NETWORK_UNAVAILABLE');
    const g = this.grants.get(grantId);
    if (!g) throw new Error('Grant does not exist');
    if (actor !== g.owner) throw new Error('Unauthorized proof reporter');

    const record = {
      txHash: this._nextTxHash('0xprf'),
      grantId,
      revision,
      incidentHash,
      boundary,
      ruleCode,
      timestamp: this.now(),
    };
    this.proofs.push(record);
    return record;
  }

  vaultDeposit(actor, grantId, amount) {
    const g = this.grants.get(grantId);
    if (!g || g.revoked) throw new Error('Grant inactive');
    if (actor !== g.owner) throw new Error('Only grant owner');
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid deposit amount');
    }
    this.vaultBalances.set(grantId, (this.vaultBalances.get(grantId) ?? 0) + amount);
    return { balance: this.vaultBalances.get(grantId) };
  }

  getVaultState(grantId, recipient = null) {
    if (!this.available) return { ok: false, reason: 'ME_NETWORK_UNAVAILABLE', source: 'local-mock' };
    const bal = this.vaultBalances.get(grantId) ?? 0;
    const spent = this.vaultSpent.get(grantId) ?? 0;
    const allowed = recipient ? Boolean(this.vaultAllowlist.get(grantId)?.has(recipient)) : null;
    return {
      ok: true,
      source: 'local-mock',
      balance: bal,
      spent,
      recipientAllowed: allowed,
    };
  }

  simulateVaultSpend({ caller, grantId, expectedRevision, orderId, recipient, amount }) {
    try {
      if (!this.available) throw new Error('ME_NETWORK_UNAVAILABLE');
      const g = this.grants.get(grantId);
      if (!g) throw new Error('Grant not found');
      if (g.revoked) throw new Error('Grant revoked');
      if (g.expiresAt !== 0 && this.now() > g.expiresAt) throw new Error('Grant expired');
      if (g.revision !== expectedRevision) throw new Error('Stale or forged revision');
      if (caller !== g.agentId && caller !== g.owner) throw new Error('Unauthorized caller');
      if (!this.vaultAllowlist.get(grantId)?.has(recipient)) throw new Error('Recipient not allowlisted');
      if (this.vaultConsumedOrders.get(grantId)?.has(orderId)) throw new Error('Duplicate order');
      const bal = this.vaultBalances.get(grantId) ?? 0;
      const spent = this.vaultSpent.get(grantId) ?? 0;
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
        throw new Error('Invalid spend amount');
      }
      if (bal < amount) throw new Error('Insufficient vault balance');
      if (spent + amount > g.totalBudget) throw new Error('Exceeds cumulative budget');
      if (amount > g.perOrderCap) {
        const ex = this.vaultExceptions.get(grantId)?.get(orderId);
        if (!ex || ex.expectedRevision !== expectedRevision || ex.recipient !== recipient || ex.amount !== amount) {
          throw new Error('Exceeds per-order cap without exception');
        }
      }
      return { ok: true, wouldRevert: false, reason: 'OK', source: 'local-mock' };
    } catch (err) {
      return { ok: false, wouldRevert: true, reason: err.message, source: 'local-mock' };
    }
  }

  vaultApproveException(actor, grantId, expectedRevision, orderId, recipient, amount) {
    const g = this.grants.get(grantId);
    if (!g || g.revoked) throw new Error('Grant inactive');
    if (actor !== g.owner) throw new Error('Only grant owner');
    if (g.revision !== expectedRevision) throw new Error('Revision mismatch');
    if (!this.vaultAllowlist.get(grantId)?.has(recipient)) {
      throw new Error('Recipient not allowed');
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid exception amount');
    }
    this.vaultExceptions.get(grantId).set(orderId, { expectedRevision, recipient, amount });
  }

  vaultExecuteSpend({ caller, grantId, expectedRevision, orderId, recipient, amount }) {
    if (!this.available) throw new Error('ME_NETWORK_UNAVAILABLE');
    const g = this.grants.get(grantId);
    if (!g) throw new Error('Grant not found');
    if (g.revoked) throw new Error('Grant revoked');
    if (g.expiresAt !== 0 && this.now() > g.expiresAt) throw new Error('Grant expired');
    if (g.revision !== expectedRevision) throw new Error('Stale or forged revision');
    if (caller !== g.agentId && caller !== g.owner) throw new Error('Unauthorized caller');
    if (!this.vaultAllowlist.get(grantId)?.has(recipient)) {
      throw new Error('Recipient not allowlisted');
    }
    const consumed = this.vaultConsumedOrders.get(grantId);
    if (consumed.has(orderId)) throw new Error('Duplicate order');
    const bal = this.vaultBalances.get(grantId) ?? 0;
    const spent = this.vaultSpent.get(grantId) ?? 0;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid spend amount');
    }
    if (bal < amount) throw new Error('Insufficient vault balance');
    if (spent + amount > g.totalBudget) throw new Error('Exceeds cumulative budget');

    if (amount > g.perOrderCap) {
      const ex = this.vaultExceptions.get(grantId).get(orderId);
      if (
        !ex ||
        ex.expectedRevision !== expectedRevision ||
        ex.recipient !== recipient ||
        ex.amount !== amount
      ) {
        throw new Error('Exceeds per-order cap without exception');
      }
      this.vaultExceptions.get(grantId).delete(orderId);
    }

    consumed.add(orderId);
    this.vaultSpent.set(grantId, spent + amount);
    this.vaultBalances.set(grantId, bal - amount);
    return {
      txHash: this._nextTxHash('0xvlt'),
      remainingBudget: g.totalBudget - (spent + amount),
    };
  }
}
