import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { grantIdToBytes32 } from './mandate.js';
import { ME_TESTNET_CONFIG, MeNetworkAdapter } from './me-adapter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REGISTRY_ABI_PATH = resolve(__dirname, '..', 'abi', 'VetoMandateRegistry.json');

function loadRegistrySelectors() {
  const raw = JSON.parse(readFileSync(REGISTRY_ABI_PATH, 'utf8'));
  return raw.methodIdentifiers;
}

function pad32(hexWithoutPrefix) {
  return hexWithoutPrefix.replace(/^0x/, '').toLowerCase().padStart(64, '0');
}

function encodeUint32(n) {
  return pad32(BigInt(n).toString(16));
}

function decodeBoolWord(wordHex) {
  return BigInt('0x' + wordHex) !== 0n;
}

function decodeAbiString(dataHex, offsetBytes) {
  const startChar = offsetBytes * 2;
  if (startChar + 64 > dataHex.length) return '';
  const len = Number(BigInt('0x' + dataHex.slice(startChar, startChar + 64)));
  const strHex = dataHex.slice(startChar + 64, startChar + 64 + len * 2);
  return Buffer.from(strHex, 'hex').toString('utf8');
}

/**
 * Encode `isGrantActive(bytes32 grantId, uint32 expectedRevision, bytes32 expectedMandateHash)`.
 */
export function encodeIsGrantActiveCall(grantId, expectedRevision, expectedMandateHash) {
  const selectors = loadRegistrySelectors();
  const selector = selectors['isGrantActive(bytes32,uint32,bytes32)'];
  const gBytes = grantIdToBytes32(grantId);
  const hashBytes = expectedMandateHash
    ? pad32(expectedMandateHash)
    : '0'.repeat(64);
  return '0x' + selector + pad32(gBytes) + encodeUint32(expectedRevision) + hashBytes;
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
 * Zero-dependency ME Testnet JSON-RPC reader adapter for VetoMandateRegistry.
 * Performs fail-closed `eth_call` checks against Chain ID 400 before every trade.
 */
export class MeRpcAdapter {
  constructor({
    rpcUrl = ME_TESTNET_CONFIG.defaultEvmRpcUrl,
    registryAddress,
    vaultAddress = null,
    timeoutMs = 6000,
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
        throw new Error(payload.error.message || 'RPC error');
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

  async isGrantActive(grantId, expectedRevision, expectedMandateHash) {
    try {
      const chainId = await this.getChainId();
      if (chainId !== ME_TESTNET_CONFIG.evmChainId) {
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
