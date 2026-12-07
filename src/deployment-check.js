import { readFileSync } from 'node:fs';
import { ME_TESTNET_CONFIG } from './me-adapter.js';
import { MeRpcAdapter } from './me-rpc-adapter.js';

export function requireMeChain(chainId) {
  if (Number(chainId) !== ME_TESTNET_CONFIG.evmChainId) {
    throw new Error('Expected ME testnet chain 400');
  }
}

export async function verifyDeployment(manifest, fetchImpl = fetch) {
  requireMeChain(manifest.evmChainId);
  const { registryAddress, vaultAddress, rpcUrl } = manifest;
  for (const [name, address] of Object.entries({ registryAddress, vaultAddress })) {
    if (!/^0x[0-9a-f]{40}$/i.test(address) || /^0x0{40}$/i.test(address)) {
      throw new Error('Invalid deployment address: ' + name);
    }
  }
  if (registryAddress.toLowerCase() === vaultAddress.toLowerCase()) throw new Error('Contract addresses must differ');
  if (!rpcUrl) throw new Error('Missing deployment RPC URL');
  const rpc = new MeRpcAdapter({ registryAddress, rpcUrl, fetchImpl });
  requireMeChain(await rpc.getChainId());
  const block = await rpc.rpcCall('eth_blockNumber');
  if (!/^0x[0-9a-f]+$/i.test(block)) throw new Error('Invalid RPC block number');
  await Promise.all([registryAddress, vaultAddress].map(async (address) => {
    const code = await rpc.rpcCall('eth_getCode', [address, block]);
    if (!/^0x(?:[0-9a-f]{2})+$/i.test(code)) throw new Error('No contract code at ' + address);
  }));
  const artifact = JSON.parse(readFileSync(new URL('../abi/VetoVault.json', import.meta.url), 'utf8'));
  const data = '0x' + artifact.methodIdentifiers['registry()'];
  const word = await rpc.rpcCall('eth_call', [{ to: vaultAddress, data }, block]);
  if (typeof word !== 'string' || word.toLowerCase() !== '0x' + '0'.repeat(24) + registryAddress.slice(2).toLowerCase()) {
    throw new Error('Vault registry does not match deployment manifest');
  }
  return { chainId: ME_TESTNET_CONFIG.evmChainId, block, registryAddress, vaultAddress };
}
