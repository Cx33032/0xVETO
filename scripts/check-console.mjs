// Read the same endpoints as the desktop app. No wallet or signing required.
const base = process.argv[2] ?? 'http://127.0.0.1:8787';
async function read(path) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status);
  const body = await response.json();
  if (body.meMode !== 'testnet') throw new Error(path + ' is not in testnet mode');
  return body;
}
try {
  const [health, contracts, state] = await Promise.all(['/api/health', '/api/contracts', '/api/state'].map(read));
  if (health.chain?.evmChainId !== 400 || !contracts.contracts?.VetoVault?.abi?.length ||
      !contracts.contracts?.VetoMandateRegistry?.abi?.length) throw new Error('Missing ME testnet configuration or ABIs');
  for (const field of ['registryAddress', 'vaultAddress']) {
    if (!/^0x[0-9a-f]{40}$/i.test(health[field]) || health[field] !== contracts[field] || health[field] !== state[field])
      throw new Error('Inconsistent ' + field);
  }
  if (!state.agents?.length) throw new Error('No agents enrolled');
  for (const agent of state.agents) {
    const { source, reason } = agent.meStatus;
    if (source !== 'me-testnet-rpc' || ['ME_NETWORK_UNAVAILABLE', 'ME_CHAIN_MISMATCH'].includes(reason))
      throw new Error(agent.agentId + ': ' + reason);
    console.log(agent.agentId, agent.grantId, agent.displayStatus, reason);
  }
  console.log('Testnet API reachable. GRANT_NOT_FOUND means owner registration is pending.');
} catch (error) {
  console.error('Console check failed:', error.message);
  process.exitCode = 1;
}
