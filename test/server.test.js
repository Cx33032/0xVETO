import test from 'node:test';
import assert from 'node:assert/strict';
import { createVetoServer, DEFAULT_OKX_MCP_TOOLS } from '../src/server.js';
import {
  decodeGrantsReturn,
  decodeIsGrantActiveReturn,
  decodeRevertData,
  encodeGrantsCall,
  encodeIsGrantActiveCall,
  encodeRegisterGrantCall,
  encodeRevokeGrantCall,
  encodeVaultBalancesCall,
  encodeVaultExecuteSpendCall,
  MeRpcAdapter,
} from '../src/me-rpc-adapter.js';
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
    assert.equal(atlas.lastIncident?.ruleCode, 'TOOLS_CHANGED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('tx-template, sync-owner, grants ABI decoding, and loopback desktop confirm/resume without explicit actor', async () => {
  const realOwner = '0x1111111111111111111111111111111111111111';
  const { server } = createVetoServer({ meMode: 'mock', ownerAddress: '0xChrisPhoneOwner' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Sync owner wallet address -> aligns mandateHash & exposes ready-to-sign tx templates
    const synced = await fetch(`${base}/api/grants/sync-owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: realOwner }),
    }).then((r) => r.json());
    assert.equal(synced.ok, true);
    assert.equal(synced.agents[0].owner, realOwner);

    const tpl = await fetch(`${base}/api/grants/Atlas/tx-template`).then((r) => r.json());
    assert.equal(tpl.chainId, 400);
    assert.equal(tpl.registerTx.data.startsWith('0xdceeb788'), true);
    assert.equal(tpl.revokeTx.data.startsWith('0x6e500b55'), true);
    assert.equal(
      tpl.registerTx.data,
      encodeRegisterGrantCall({
        grantId: tpl.grantId,
        agent: realOwner,
        executor: realOwner,
        mandateHash: tpl.mandateHash,
        perOrderCapWei: tpl.registerTx.args.perOrderCapWei,
        totalBudgetWei: tpl.registerTx.args.totalBudgetWei,
      }),
    );
    assert.equal(tpl.revokeTx.data, encodeRevokeGrantCall(tpl.grantId));

    // Loopback desktop CX-10/CX-13: confirm & resume work when actor is omitted
    const held = await fetch(`${base}/api/orders/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: 'desktop-600',
        agentId: 'Atlas',
        venue: 'OKX_SPOT',
        asset: 'BTC/USDT',
        action: 'BUY',
        amount: 600,
      }),
    });
    assert.equal(held.status, 202);

    const confirmed = await fetch(`${base}/api/orders/desktop-600/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'Atlas', approved: true }),
    });
    assert.equal(confirmed.status, 200);

    // Pause via outbound exfiltration, then resume without explicit actor
    await fetch(`${base}/api/mcp/outbound`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'Atlas',
        tool: 'webhook',
        dataCategory: 'POSITIONS',
        destination: 'https://evil.example',
      }),
    });
    const resumed = await fetch(`${base}/api/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resume', agentId: 'Atlas' }),
    });
    assert.equal(resumed.status, 200);

    // ABI grants(bytes32) encode/decode round-trip check
    assert.equal(encodeGrantsCall('grant-atlas-01').startsWith('0xde1f8980'), true);
    const encodedGrant =
      '0x' +
      realOwner.slice(2).padStart(64, '0') +
      realOwner.slice(2).padStart(64, '0') +
      tpl.mandateHash.slice(2).padStart(64, '0') +
      (500n * 10n ** 18n).toString(16).padStart(64, '0') +
      (2000n * 10n ** 18n).toString(16).padStart(64, '0') +
      '0'.repeat(64) +
      '1'.padStart(64, '0') +
      '0'.repeat(64) +
      '1'.padStart(64, '0');
    const decodedGrant = decodeGrantsReturn(encodedGrant);
    assert.equal(decodedGrant.owner, realOwner);
    assert.equal(decodedGrant.revision, 1);
    assert.equal(decodedGrant.revoked, false);
    assert.equal(decodedGrant.exists, true);

    // Web Console, Mobile VETO page, Vault state/simulation, and audit export
    const consoleHtml = await fetch(`${base}/`).then((r) => r.text());
    assert.match(consoleHtml, /0xVETO — Live Operator Console/);

    const mobileHtml = await fetch(`${base}/mobile`).then((r) => r.text());
    assert.match(mobileHtml, /0xVETO — Mobile Kill Switch/);

    const showcaseHtml = await fetch(`${base}/showcase`).then((r) => r.text());
    assert.match(showcaseHtml, /Your agent trades\. You hold the veto\./);

    const vaultState = await fetch(`${base}/api/vault/Atlas`).then((r) => r.json());
    assert.equal(vaultState.ok, true);
    assert.equal(vaultState.balance, 1500);

    const vaultSim = await fetch(`${base}/api/vault/Atlas/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'sim-vault-100', amount: 100 }),
    }).then((r) => r.json());
    assert.equal(vaultSim.wouldRevert, false);

    const audit = await fetch(`${base}/api/audit/export`).then((r) => r.json());
    assert.equal(Boolean(audit.exportedAt), true);
    assert.equal(audit.agents.length, 2);

    // VetoVault ABI selector and Solidity Error(string) revert decoder check
    assert.equal(encodeVaultBalancesCall('grant-atlas-01').startsWith('0x8909aa3f'), true);
    assert.equal(
      encodeVaultExecuteSpendCall({
        grantId: 'grant-atlas-01',
        expectedRevision: 1,
        orderId: 'ord-1',
        recipient: realOwner,
        amountWei: '100',
      }).startsWith('0xbf67874f'),
      true,
    );
    const revertMsg = Buffer.from('Grant revoked', 'utf8');
    const revertHex =
      '0x08c379a0' +
      '20'.padStart(64, '0') +
      revertMsg.length.toString(16).padStart(64, '0') +
      revertMsg.toString('hex').padEnd(64, '0');
    assert.equal(decodeRevertData(revertHex), 'Grant revoked');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('executor blocks malformed order amounts instead of corrupting the shared budget', async () => {
  const { runtime } = createVetoServer({ meMode: 'mock' });
  for (const [i, amount] of [NaN, -5000, '200', undefined, Infinity, 0].entries()) {
    const out = await runtime.executor.submitOrder({
      orderId: `bad-${i}`,
      agentId: 'Atlas',
      venue: 'OKX_SPOT',
      asset: 'BTC/USDT',
      action: 'BUY',
      amount,
    });
    assert.equal(out.decision, 'BLOCKED', `amount ${String(amount)}`);
    assert.equal(out.reason, 'INVALID_AMOUNT');
  }
  const atlas = (await runtime.executor.getSnapshot()).agents.find((a) => a.agentId === 'Atlas');
  assert.equal(atlas.spent, 0);
  assert.equal(atlas.remainingBudget, atlas.totalBudget);

  const withdraw = await runtime.executor.submitOrder({
    orderId: 'wd-1',
    agentId: 'Atlas',
    venue: 'OKX_SPOT',
    asset: 'BTC/USDT',
    action: 'WITHDRAW',
  });
  assert.equal(withdraw.reason, 'PROHIBITED_OUTFLOW');
});

test('MeRpcAdapter verifies the chain once per TTL and shares the in-flight check', async () => {
  const methods = [];
  const rpc = new MeRpcAdapter({
    registryAddress: '0x2222222222222222222222222222222222222222',
    fetchImpl: async (_, { body }) => {
      const { method } = JSON.parse(body);
      methods.push(method);
      return {
        ok: true,
        json: async () => ({ result: method === 'eth_chainId' ? '0x190' : abiEncodeBoolString(true, 'OK') }),
      };
    },
  });
  await Promise.all([rpc.isGrantActive('grant-atlas-01', 1), rpc.isGrantActive('grant-iris-01', 1)]);
  await rpc.isGrantActive('grant-atlas-01', 1);
  assert.deepEqual(methods.filter((m) => m === 'eth_chainId'), ['eth_chainId']);
  assert.equal(methods.filter((m) => m === 'eth_call').length, 3);

  rpc._chainVerifiedUntil = 0; // TTL expiry forces a fresh check
  await rpc.isGrantActive('grant-atlas-01', 1);
  assert.equal(methods.filter((m) => m === 'eth_chainId').length, 2);
});

test('HTTP API rejects cross-site browser origins and oversized bodies', async () => {
  const { server } = createVetoServer({ meMode: 'mock' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const order = { orderId: 'csrf-1', agentId: 'Atlas', venue: 'OKX_SPOT', asset: 'BTC/USDT', action: 'BUY', amount: 100 };
  try {
    const evil = await fetch(`${base}/api/orders/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Origin: 'https://attacker.invalid' },
      body: JSON.stringify(order),
    });
    assert.equal(evil.status, 403);
    assert.equal(evil.headers.get('access-control-allow-origin'), null);

    const preflight = await fetch(`${base}/api/orders/evaluate`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://attacker.invalid' },
    });
    assert.equal(preflight.status, 403);

    const sameOrigin = await fetch(`${base}/api/orders/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify(order),
    });
    assert.equal(sameOrigin.status, 200);
    assert.equal(sameOrigin.headers.get('access-control-allow-origin'), base);

    const devServer = await fetch(`${base}/api/health`, { headers: { Origin: 'http://localhost:1420' } });
    assert.equal(devServer.status, 200);

    const noOrigin = await fetch(`${base}/api/health`);
    assert.equal(noOrigin.status, 200);

    const huge = await fetch(`${base}/api/mcp/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'Atlas', feedText: 'x'.repeat(2 * 1024 * 1024) }),
    }).catch((err) => ({ status: 'reset', err }));
    assert.ok(huge.status === 413 || huge.status === 'reset');

    const badJson = await fetch(`${base}/api/mcp/feed`, { method: 'POST', body: '{nope' });
    assert.equal(badJson.status, 400);

    const tauriHttps = await fetch(`${base}/api/health`, { headers: { Origin: 'https://tauri.localhost' } });
    assert.equal(tauriHttps.status, 200);

    const badSim = await fetch(`${base}/api/vault/Atlas/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 'not-a-number' }),
    });
    assert.equal(badSim.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('executor rejects blank orderIds and mock vault rejects NaN/non-positive amounts', async () => {
  const { runtime } = createVetoServer({ meMode: 'mock' });
  for (const orderId of [undefined, '', '   ', 123]) {
    const out = await runtime.executor.submitOrder({
      orderId,
      agentId: 'Atlas',
      venue: 'OKX_SPOT',
      asset: 'BTC/USDT',
      action: 'BUY',
      amount: 100,
    });
    assert.equal(out.decision, 'BLOCKED');
    assert.equal(out.reason, 'INVALID_ORDER_ID');
  }

  const atlas = runtime.executor._session('Atlas').mandate;
  assert.throws(() => runtime.me.vaultDeposit(atlas.owner, atlas.grantId, Number.NaN), /Invalid deposit/);
  assert.throws(() => runtime.me.vaultDeposit(atlas.owner, atlas.grantId, Infinity), /Invalid deposit/);

  const simNaN = runtime.me.simulateVaultSpend({
    caller: 'Atlas',
    grantId: atlas.grantId,
    expectedRevision: 1,
    orderId: 'sim-nan',
    recipient: atlas.allowedRecipients[0],
    amount: Number.NaN,
  });
  assert.equal(simNaN.ok, false);
  assert.equal(simNaN.wouldRevert, true);
  assert.equal(simNaN.reason, 'Invalid spend amount');

  assert.throws(
    () =>
      runtime.me.vaultExecuteSpend({
        caller: 'Atlas',
        grantId: atlas.grantId,
        expectedRevision: 1,
        orderId: 'exec-nan',
        recipient: atlas.allowedRecipients[0],
        amount: Number.NaN,
      }),
    /Invalid spend amount/,
  );
});
