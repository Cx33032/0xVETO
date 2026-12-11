import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { grantIdToBytes32 } from './mandate.js';
import { ME_TESTNET_CONFIG, MeNetworkAdapter } from './me-adapter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REGISTRY_ABI_PATH = resolve(__dirname, '..', 'abi', 'VetoMandateRegistry.json');
const VAULT_ABI_PATH = resolve(__dirname, '..', 'abi', 'VetoVault.json');

// Selectors never change at runtime; parse each ABI artifact once instead of
// re-reading and re-parsing ~20 KB of JSON on every encode call.
const selectorCache = new Map();
function loadSelectors(path) {
  let selectors = selectorCache.get(path);
  if (!selectors) {
    selectors = JSON.parse(readFileSync(path, 'utf8')).methodIdentifiers;
    selectorCache.set(path, selectors);
  }
  return selectors;
}

function pad32(hexWithoutPrefix) {
  return hexWithoutPrefix.replace(/^0x/, '').toLowerCase().padStart(64, '0');
}

function encodeUint(n) {
  return pad32(BigInt(n).toString(16));
}

function encodeBool(flag) {
  return pad32(flag ? '1' : '0');
}

function encodeAddress(addr) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr ?? '')) {
    throw new Error(`Invalid EVM address: ${addr}`);
  }
  return pad32(addr);
}

function decodeAddressWord(wordHex) {
  return '0x' + wordHex.slice(24).toLowerCase();
}

function decodeBoolWord(wordHex) {
  return BigInt('0x' + wordHex) !== 0n;
}

function decodeUintWord(wordHex) {
  const clean = (wordHex ?? '').replace(/^0x/, '');
  if (!clean) return '0';
  return BigInt('0x' + clean.slice(0, 64)).toString();
}

function decodeAbiString(dataHex, offsetBytes) {
  const startChar = offsetBytes * 2;
  if (startChar + 64 > dataHex.length) return '';
  const len = Number(BigInt('0x' + dataHex.slice(startChar, startChar + 64)));
  const strHex = dataHex.slice(startChar + 64, startChar + 64 + len * 2);
  return Buffer.from(strHex, 'hex').toString('utf8');
}

/**
 * Decode standard Solidity Error(string) revert data (0x08c379a0...).
 */
export function decodeRevertData(rawHex) {
  const clean = (rawHex ?? '').replace(/^0x/, '');
  if (!clean.startsWith('08c379a0') || clean.length < 8 + 128) {
    return null;
  }
  const body = clean.slice(8);
  const offset = Number(BigInt('0x' + body.slice(0, 64)));
  return decodeAbiString(body, offset) || null;
}

/**
 * Encode `isGrantActive(bytes32 grantId, uint32 expectedRevision, bytes32 expectedMandateHash)`.
 */
export function encodeIsGrantActiveCall(grantId, expectedRevision, expectedMandateHash) {
  const selectors = loadSelectors(REGISTRY_ABI_PATH);
  const selector = selectors['isGrantActive(bytes32,uint32,bytes32)'];
  const gBytes = grantIdToBytes32(grantId);
  const hashBytes = expectedMandateHash ? pad32(expectedMandateHash) : '0'.repeat(64);
  return '0x' + selector + pad32(gBytes) + encodeUint(expectedRevision) + hashBytes;
}

/**
 * Decode `(bool active, string reason)` returned by `VetoMandateRegistry.isGrantActive`.
 */
export function decodeIsGrantActiveReturn(rawHex) {
  const clean = (rawHex ?? '').replace(/^0x/, '');
  if (clean.length < 128) {
    throw new Error('Unexpected ABI response length for isGrantActive');
  }
  const active = decodeBoolWord(clean.slice(0, 64));
  const offset = Number(BigInt('0x' + clean.slice(64, 128)));
  const reason = decodeAbiString(clean, offset);
  return { active, reason };
}

/**
 * Encode `grants(bytes32 grantId)`.
 */
export function encodeGrantsCall(grantId) {
  const selectors = loadSelectors(REGISTRY_ABI_PATH);
  const selector = selectors['grants(bytes32)'];
  return '0x' + selector + pad32(grantIdToBytes32(grantId));
}

/**
 * Decode 9-field struct returned by `VetoMandateRegistry.grants(bytes32)`.
 */
export function decodeGrantsReturn(rawHex) {
  const clean = (rawHex ?? '').replace(/^0x/, '');
  if (clean.length < 64 * 9) {
    throw new Error('Unexpected ABI response length for grants');
  }
  const word = (idx) => clean.slice(idx * 64, (idx + 1) * 64);
  return {
    owner: decodeAddressWord(word(0)),
    agent: decodeAddressWord(word(1)),
    mandateHash: '0x' + word(2),
    perOrderCapWei: BigInt('0x' + word(3)).toString(),
    totalBudgetWei: BigInt('0x' + word(4)).toString(),
    expiresAt: Number(BigInt('0x' + word(5))),
    revision: Number(BigInt('0x' + word(6))),
    revoked: decodeBoolWord(word(7)),
    exists: decodeBoolWord(word(8)),
  };
}

/**
 * Encode `registerGrant(bytes32,address,address,bytes32,uint256,uint256,uint64)`.
 */
export function encodeRegisterGrantCall({
  grantId,
  agent,
  executor,
  mandateHash,
  perOrderCapWei,
  totalBudgetWei,
  expiresAt = 0,
}) {
  const selectors = loadSelectors(REGISTRY_ABI_PATH);
  const selector = selectors['registerGrant(bytes32,address,address,bytes32,uint256,uint256,uint64)'];
  return (
    '0x' +
    selector +
    pad32(grantIdToBytes32(grantId)) +
    encodeAddress(agent) +
    encodeAddress(executor) +
    pad32(mandateHash) +
    encodeUint(perOrderCapWei) +
    encodeUint(totalBudgetWei) +
    encodeUint(expiresAt)
  );
}

/**
 * Encode `revokeGrant(bytes32 grantId)`.
 */
export function encodeRevokeGrantCall(grantId) {
  const selectors = loadSelectors(REGISTRY_ABI_PATH);
  const selector = selectors['revokeGrant(bytes32)'];
  return '0x' + selector + pad32(grantIdToBytes32(grantId));
}

/**
 * Encode VetoVault read/write calldata using compiler-verified selectors from abi/VetoVault.json.
 */
export function encodeVaultBalancesCall(grantId) {
  const selectors = loadSelectors(VAULT_ABI_PATH);
  return '0x' + selectors['balances(bytes32)'] + pad32(grantIdToBytes32(grantId));
}

export function encodeVaultSpentCall(grantId) {
  const selectors = loadSelectors(VAULT_ABI_PATH);
  return '0x' + selectors['spent(bytes32)'] + pad32(grantIdToBytes32(grantId));
}

export function encodeVaultAllowedRecipientCall(grantId, recipient) {
  const selectors = loadSelectors(VAULT_ABI_PATH);
  return (
    '0x' +
    selectors['allowedRecipients(bytes32,address)'] +
    pad32(grantIdToBytes32(grantId)) +
    encodeAddress(recipient)
  );
}

export function encodeVaultDepositCall(grantId) {
  const selectors = loadSelectors(VAULT_ABI_PATH);
  return '0x' + selectors['depositForGrant(bytes32)'] + pad32(grantIdToBytes32(grantId));
}

export function encodeVaultSetRecipientCall(grantId, recipient, allowed) {
  const selectors = loadSelectors(VAULT_ABI_PATH);
  return (
    '0x' +
    selectors['setAllowedRecipient(bytes32,address,bool)'] +
    pad32(grantIdToBytes32(grantId)) +
    encodeAddress(recipient) +
    encodeBool(allowed)
  );
}

export function encodeVaultExecuteSpendCall({
  grantId,
  expectedRevision,
  orderId,
  recipient,
  amountWei,
}) {
  const selectors = loadSelectors(VAULT_ABI_PATH);
  return (
    '0x' +
    selectors['executeSpend(bytes32,uint32,bytes32,address,uint256)'] +
    pad32(grantIdToBytes32(grantId)) +
    encodeUint(expectedRevision) +
    pad32(grantIdToBytes32(orderId)) +
    encodeAddress(recipient) +
    encodeUint(amountWei)
  );
}

/**
 * Zero-dependency ME Testnet JSON-RPC reader + eth_call simulator for
 * VetoMandateRegistry and VetoVault on Chain ID 400.
 */
export class MeRpcAdapter {
  constructor({
    rpcUrl = ME_TESTNET_CONFIG.defaultEvmRpcUrl,
    registryAddress,
    vaultAddress = null,
    timeoutMs = 6000,
    chainIdTtlMs = 30_000,
    fetchImpl = fetch,
  } = {}) {
    if (!registryAddress) {
      throw new Error('registryAddress is required for MeRpcAdapter');
    }
    this.rpcUrl = rpcUrl;
    this.registryAddress = registryAddress;
    this.vaultAddress = vaultAddress;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    this.chainIdTtlMs = chainIdTtlMs;
    this._chainVerifiedUntil = 0;
    this._chainCheck = null;
    this.fallbackLocal = new MeNetworkAdapter();
  }

  async rpcCall(method, params = []) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const payload = await res.json();
      if (payload.error) {
        const err = new Error(payload.error.message || 'RPC error');
        err.data = payload.error.data ?? null;
        throw err;
      }
      return payload.result;
    } finally {
      clearTimeout(timer);
    }
  }

  async getChainId() {
    const hex = await this.rpcCall('eth_chainId', []);
    return Number(BigInt(hex));
  }

  /**
   * Fail-closed chain identity guard shared by every read. Only a successful
   * match against chain 400 is cached (for `chainIdTtlMs`), so a dashboard poll
   * no longer pays an extra `eth_chainId` round-trip per read, while a wrong or
   * unreachable chain is re-checked on every call. Concurrent callers share one
   * in-flight request. Returns null when verified, otherwise the mismatched id.
   */
  async _assertMeChain() {
    if (Date.now() < this._chainVerifiedUntil) return null;
    this._chainCheck ??= this.getChainId().finally(() => {
      this._chainCheck = null;
    });
    const chainId = await this._chainCheck;
    if (chainId !== ME_TESTNET_CONFIG.evmChainId) {
      this._chainVerifiedUntil = 0;
      return chainId;
    }
    this._chainVerifiedUntil = Date.now() + this.chainIdTtlMs;
    return null;
  }

  async getGrant(grantId) {
    try {
      const chainId = await this._assertMeChain();
      if (chainId !== null) {
        return { ok: false, reason: 'ME_CHAIN_MISMATCH', chainId, source: 'me-testnet-rpc' };
      }
      const data = encodeGrantsCall(grantId);
      const raw = await this.rpcCall('eth_call', [{ to: this.registryAddress, data }, 'latest']);
      return {
        ok: true,
        source: 'me-testnet-rpc',
        registryAddress: this.registryAddress,
        ...decodeGrantsReturn(raw),
      };
    } catch (err) {
      return {
        ok: false,
        reason: 'ME_NETWORK_UNAVAILABLE',
        error: err.message,
        source: 'me-testnet-rpc',
      };
    }
  }

  async getVaultState(grantId, recipient = null) {
    if (!this.vaultAddress) {
      return { ok: false, reason: 'VAULT_NOT_CONFIGURED', source: 'me-testnet-rpc' };
    }
    try {
      const chainId = await this._assertMeChain();
      if (chainId !== null) {
        return { ok: false, reason: 'ME_CHAIN_MISMATCH', chainId, source: 'me-testnet-rpc' };
      }
      const calls = [
        this.rpcCall('eth_call', [{ to: this.vaultAddress, data: encodeVaultBalancesCall(grantId) }, 'latest']),
        this.rpcCall('eth_call', [{ to: this.vaultAddress, data: encodeVaultSpentCall(grantId) }, 'latest']),
      ];
      const checkRecipient = recipient && /^0x[0-9a-fA-F]{40}$/.test(recipient);
      if (checkRecipient) {
        calls.push(
          this.rpcCall('eth_call', [
            { to: this.vaultAddress, data: encodeVaultAllowedRecipientCall(grantId, recipient) },
            'latest',
          ]),
        );
      }
      const [balRaw, spentRaw, allowRaw] = await Promise.all(calls);
      return {
        ok: true,
        source: 'me-testnet-rpc',
        vaultAddress: this.vaultAddress,
        balanceWei: decodeUintWord(balRaw),
        spentWei: decodeUintWord(spentRaw),
        recipientAllowed: checkRecipient ? decodeBoolWord(allowRaw.replace(/^0x/, '').slice(0, 64)) : null,
      };
    } catch (err) {
      return {
        ok: false,
        reason: 'ME_NETWORK_UNAVAILABLE',
        error: err.message,
        source: 'me-testnet-rpc',
      };
    }
  }

  /**
   * Pre-signature `eth_call` simulation of `VetoVault.executeSpend(...)` on ME Testnet.
   */
  async simulateVaultSpend({ from, grantId, expectedRevision, orderId, recipient, amountWei }) {
    if (!this.vaultAddress) {
      return { ok: false, wouldRevert: true, reason: 'VAULT_NOT_CONFIGURED', source: 'me-testnet-rpc' };
    }
    try {
      const chainId = await this._assertMeChain();
      if (chainId !== null) {
        return { ok: false, wouldRevert: true, reason: 'ME_CHAIN_MISMATCH', chainId, source: 'me-testnet-rpc' };
      }
      const data = encodeVaultExecuteSpendCall({
        grantId,
        expectedRevision,
        orderId,
        recipient,
        amountWei,
      });
      const callObj = { to: this.vaultAddress, data };
      if (from && /^0x[0-9a-fA-F]{40}$/.test(from)) callObj.from = from;
      await this.rpcCall('eth_call', [callObj, 'latest']);
      return { ok: true, wouldRevert: false, reason: 'OK', source: 'me-testnet-rpc' };
    } catch (err) {
      const revertReason = decodeRevertData(err.data) || err.message;
      return {
        ok: false,
        wouldRevert: true,
        reason: revertReason,
        source: 'me-testnet-rpc',
      };
    }
  }

  async isGrantActive(grantId, expectedRevision, expectedMandateHash) {
    try {
      const chainId = await this._assertMeChain();
      if (chainId !== null) {
        return { active: false, reason: 'ME_CHAIN_MISMATCH', chainId, source: 'me-testnet-rpc' };
      }
      const data = encodeIsGrantActiveCall(grantId, expectedRevision, expectedMandateHash);
      const raw = await this.rpcCall('eth_call', [
        { to: this.registryAddress, data },
        'latest',
      ]);
      const decoded = decodeIsGrantActiveReturn(raw);
      return {
        ...decoded,
        source: 'me-testnet-rpc',
        registryAddress: this.registryAddress,
      };
    } catch (err) {
      return {
        active: false,
        reason: 'ME_NETWORK_UNAVAILABLE',
        error: err.message,
        source: 'me-testnet-rpc',
      };
    }
  }
}

/**
 * Optional read-only ME ID status lookup via ME Hub REST endpoint.
 * Never throws; gracefully marks unavailable when endpoint is unreachable.
 */
export async function lookupMeIdStatus(
  meAddress,
  { restUrl = 'https://beta-hub-1317.explorer-testnet.me', timeoutMs = 4000, fetchImpl = fetch } = {},
) {
  if (!meAddress) return { checked: false, hasMeId: false, did: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${restUrl.replace(/\/$/, '')}/metaearth/did/did?address=${encodeURIComponent(meAddress)}`;
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) return { checked: false, hasMeId: false, did: null };
    const data = await res.json();
    const did = data?.did ?? data?.info?.did ?? null;
    return { checked: true, hasMeId: Boolean(did), did };
  } catch {
    return { checked: false, hasMeId: false, did: null };
  } finally {
    clearTimeout(timer);
  }
}
