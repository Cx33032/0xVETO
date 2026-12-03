import { createHash } from 'node:crypto';

/**
 * Compute a deterministic SHA-256 hex fingerprint (0x-prefixed) for a mandate
 * without revealing private strategy notes or off-chain exchange secrets.
 */
export function computeMandateHash(mandate) {
  const canonical = {
    grantId: mandate.grantId,
    owner: mandate.owner,
    ownerMeId: mandate.ownerMeId ?? null,
    agentId: mandate.agentId,
    revision: mandate.revision,
    allowedAssets: [...(mandate.allowedAssets ?? [])].sort(),
    allowedVenues: [...(mandate.allowedVenues ?? [])].sort(),
    allowedRecipients: [...(mandate.allowedRecipients ?? [])].sort(),
    perOrderCap: mandate.perOrderCap,
    totalBudget: mandate.totalBudget,
    expiresAt: mandate.expiresAt ?? 0,
  };
  return '0x' + createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/**
 * Create a validated, versioned mandate object for an individual agent.
 */
export function createMandate({
  grantId,
  owner,
  ownerMeId = null,
  agentId,
  allowedAssets = ['BTC/USDT'],
  allowedVenues = ['OKX_SPOT', 'ME_VAULT'],
  allowedRecipients = [],
  perOrderCap,
  totalBudget,
  expiresAt = 0,
}) {
  if (!grantId || !owner || !agentId) {
    throw new Error('grantId, owner, and agentId are required');
  }
  if (!Number.isFinite(perOrderCap) || perOrderCap <= 0) {
    throw new Error('perOrderCap must be a positive number');
  }
  if (!Number.isFinite(totalBudget) || totalBudget < perOrderCap) {
    throw new Error('totalBudget must be >= perOrderCap');
  }

  const base = {
    grantId,
    owner,
    ownerMeId,
    agentId,
    revision: 1,
    allowedAssets: [...allowedAssets],
    allowedVenues: [...allowedVenues],
    allowedRecipients: [...allowedRecipients],
    perOrderCap,
    totalBudget,
    expiresAt,
  };

  return {
    ...base,
    mandateHash: computeMandateHash(base),
  };
}

/**
 * Produce an updated mandate revision signed by the owner.
 */
export function reviseMandate(existing, updates) {
  const next = {
    ...existing,
    ...updates,
    revision: existing.revision + 1,
  };
  if (!Number.isFinite(next.perOrderCap) || next.perOrderCap <= 0) {
    throw new Error('perOrderCap must be a positive number');
  }
  if (!Number.isFinite(next.totalBudget) || next.totalBudget < next.perOrderCap) {
    throw new Error('totalBudget must be >= perOrderCap');
  }
  next.mandateHash = computeMandateHash(next);
  return next;
}
