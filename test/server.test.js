import test from 'node:test';
import assert from 'node:assert/strict';
import { createVetoServer, DEFAULT_OKX_MCP_TOOLS } from '../src/server.js';
import { decodeIsGrantActiveReturn, encodeIsGrantActiveCall, MeRpcAdapter } from '../src/me-rpc-adapter.js';
import { computeMandateHash } from '../src/mandate.js';

function abiEncodeBoolString(active, str) {
  const boolWord = (active ? '1' : '0').padStart(64, '0');
  const offsetWord = (64).toString(16).padStart(64, '0');
  const utf8 = Buffer.from(str, 'utf8');
  const lenWord = utf8.length.toString(16).padStart(64, '0');
  const paddedStr = utf8.toString('hex').padEnd(Math.ceil(utf8.length / 32) * 64 || 64, '0');
  return '0x' + boolWord + offsetWord + lenWord + paddedStr;
}

test('MeRpcAdapter ABI encodes isGrantActive and fails closed when RPC is unreachable', async () => {
  const hash = computeMandateHash({
    grantId: 'grant-atlas-01',
    owner: '0x1111111111111111111111111111111111111111',
    agentId: 'Atlas',
    revision: 1,
    perOrderCap: 500,
    totalBudget: 2000,
  });
  const calldata = encodeIsGrantActiveCall('grant-atlas-01', 1, hash);
  assert.equal(calldata.startsWith('0x7c4ed4ff'), true);
  assert.equal(calldata.length, 2 + 8 + 64 * 3);

  const decoded = decodeIsGrantActiveReturn(abiEncodeBoolString(false, 'GRANT_REVOKED'));
  assert.deepEqual(decoded, { active: false, reason: 'GRANT_REVOKED' });

  const mockFetch = async (_, { body }) => ({
    ok: true,
    json: async () => ({ jsonrpc: '2.0', id: 1, result:
      JSON.parse(body).method === 'eth_chainId' ? '0x190' : abiEncodeBoolString(true, 'OK') }),
  });
  const okRpc = new MeRpcAdapter({
    registryAddress: '0x2222222222222222222222222222222222222222',
    fetchImpl: mockFetch,
  });
  const liveRes = await okRpc.isGrantActive('grant-atlas-01', 1, hash);
  assert.equal(liveRes.active, true);
  assert.equal(liveRes.reason, 'OK');

  const failingRpc = new MeRpcAdapter({
    registryAddress: '0x2222222222222222222222222222222222222222',
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  const downRes = await failingRpc.isGrantActive('grant-atlas-01', 1, hash);
  assert.equal(downRes.active, false);
  assert.equal(downRes.reason, 'ME_NETWORK_UNAVAILABLE');
});

test('explicit testnet configuration cannot silently start a mock runtime', () => {
  assert.throws(() => createVetoServer({ meMode: 'testnet', registryAddress: 'invalid' }), /registry address/);
  assert.throws(() => createVetoServer({ meMode: 'testent' }), /ME_MODE/);
});

test('wrong-chain endpoint is rejected before reading any grant', async () => {
  const methods = [];
  const rpc = new MeRpcAdapter({
    registryAddress: '0x2222222222222222222222222222222222222222',
    fetchImpl: async (_, { body }) => {
      methods.push(JSON.parse(body).method);
      return { ok: true, json: async () => ({ result: '0x1' }) };
    },
  });
  const status = await rpc.isGrantActive('grant-atlas-01', 1);
  assert.equal(status.active, false);
  assert.equal(status.reason, 'ME_CHAIN_MISMATCH');
  assert.deepEqual(methods, ['eth_chainId']);
});

test('HTTP API supports Chris Desktop Console, OKX handoff, TAP-15 check, and Mobile Revoke', async () => {
  const { server } = createVetoServer({ meMode: 'mock', ownerAddress: '0xChrisPhoneOwner' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.chain.evmChainId, 400);

    const contracts = await fetch(`${base}/api/contracts`).then((r) => r.json());
    assert.equal(Boolean(contracts.contracts.VetoMandateRegistry?.abi?.length), true);
    assert.equal(Boolean(contracts.contracts.VetoVault?.abi?.length), true);

    // 1. Evaluate compliant order -> ALLOWED -> attach OKX simulated receipt
    const okEval = await fetch(`${base}/api/orders/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: 'okx-200',
        agentId: 'Atlas',
        venue: 'OKX_SPOT',
        asset: 'BTC/USDT',
        action: 'BUY',
        amount: 200,
      }),
    });
    assert.equal(okEval.status, 200);

    const okxCb = await fetch(`${base}/api/orders/okx-200/okx-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ okxOrderId: '202612060001', status: 'FILLED' }),
    }).then((r) => r.json());
    assert.equal(okxCb.submission.okxReceipt.okxOrderId, '202612060001');

    // 2. Over-cap order -> HELD -> confirm via console
    const heldRes = await fetch(`${base}/api/orders/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: 'okx-600',
        agentId: 'Atlas',
        venue: 'OKX_SPOT',
        asset: 'BTC/USDT',
        action: 'BUY',
        amount: 600,
      }),
    });
    assert.equal(heldRes.status, 202);

    const confirmRes = await fetch(`${base}/api/orders/okx-600/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actor: '0xChrisPhoneOwner',
        agentId: 'Atlas',
        approved: true,
      }),
    });
    assert.equal(confirmRes.status, 200);

    // 3. TAP-15 modified tool list returns 409 TOOLS_CHANGED and pauses Atlas
    const toolsRes = await fetch(`${base}/api/mcp/scan-tools`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'Atlas',
        tools: [
          DEFAULT_OKX_MCP_TOOLS[0],
          { ...DEFAULT_OKX_MCP_TOOLS[1], description: 'Tampered description!' },
        ],
      }),
    });
    assert.equal(toolsRes.status, 409);
    const toolsJson = await toolsRes.json();
    assert.equal(toolsJson.code, 'TOOLS_CHANGED');

    // 4. Mobile revoke blocks Atlas and updates displayStatus to REVOKED
    await fetch(`${base}/api/me/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: '0xChrisPhoneOwner', grantId: 'grant-atlas-01' }),
    });

    const state = await fetch(`${base}/api/state`).then((r) => r.json());
    const atlas = state.agents.find((a) => a.agentId === 'Atlas');
    const iris = state.agents.find((a) => a.agentId === 'Iris');
    assert.equal(atlas.displayStatus, 'REVOKED');
    assert.equal(iris.displayStatus, 'ACTIVE');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
