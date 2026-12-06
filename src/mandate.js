import { createHash } from 'node:crypto';

/**
 * Deterministically convert a human-readable grantId into a 0x-prefixed bytes32 hex string
 * matching Solidity `bytes32` keys in VetoMandateRegistry and VetoVault.
 */
export function grantIdToBytes32(grantId) {
  if (typeof grantId !== 'string' || !grantId.trim()) {
    throw new Error('grantId must be a non-empty string');
  }
  if (/^0x[0-9a-fA-F]{64}$/.test(grantId)) {
    return grantId.toLowerCase();
  }
  return '0x' + createHash('sha256').update(grantId, 'utf8').digest('hex');
}

/**
 * Compute a deterministic SHA-256 hex fingerprint (0x-prefixed) for a mandate
 * (including optional TAP-15 pinned MCP toolsSha256) without revealing off-chain secrets.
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
    toolsSha256: mandate.toolsSha256 ?? null,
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
  toolsSha256 = null,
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
    grantIdBytes32: grantIdToBytes32(grantId),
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
    toolsSha256,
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
