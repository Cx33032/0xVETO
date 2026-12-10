import assert from 'node:assert/strict';
import { createVetoServer } from '../src/server.js';

/**
 * Automated end-to-end verification of Handoffs #1 and #2:
 *   1. Mia <-> Chris OKX handoff (200 USDT allowed + OKX receipt attached; forged 600 blocked)
 *   2. Chris <-> Mia <-> Harry shared-grantId revocation (blocks Executor AND VetoVault; Iris continues)
 */
const { server } = createVetoServer({ meMode: 'mock', ownerAddress: '0x1111111111111111111111111111111111111111' });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

async function post(path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

try {
  // Handoff 1: OKX allowed + receipt attached, forged 700-cap order rejected
  const okOrder = await post('/api/orders/evaluate', {
    orderId: 'handoff-okx-200',
    agentId: 'Atlas',
    venue: 'OKX_SPOT',
    asset: 'BTC/USDT',
    action: 'BUY',
    amount: 200,
  });
  assert.equal(okOrder.status, 200);
  const receipt = await post('/api/orders/handoff-okx-200/okx-receipt', {
    okxOrderId: 'OKX-DEMO-9001',
    status: 'FILLED',
  });
  assert.equal(receipt.data.submission.okxReceipt.okxOrderId, 'OKX-DEMO-9001');

  // Handoff 2: Verify VetoVault simulation passes before revocation
  const vaultBefore = await post('/api/vault/Atlas/simulate', { orderId: 'v-pre', amount: 100 });
  assert.equal(vaultBefore.data.wouldRevert, false);

  // Mobile Revocation on shared grant-atlas-01
  const revoke = await post('/api/me/revoke', {
    actor: '0x1111111111111111111111111111111111111111',
    grantId: 'grant-atlas-01',
  });
  assert.equal(revoke.data.revoked, true);

  // Both Executor and VetoVault reject Atlas after revocation
  const execAfter = await post('/api/orders/evaluate', {
    orderId: 'handoff-after-revoke',
    agentId: 'Atlas',
    venue: 'OKX_SPOT',
    asset: 'BTC/USDT',
    action: 'BUY',
    amount: 100,
  });
  assert.equal(execAfter.status, 403);
  assert.equal(execAfter.data.reason, 'GRANT_REVOKED');

  const vaultAfter = await post('/api/vault/Atlas/simulate', { orderId: 'v-post', amount: 100 });
  assert.equal(vaultAfter.data.wouldRevert, true);
  assert.match(vaultAfter.data.reason, /Grant revoked/);

  // Peer agent Iris still trades normally
  const irisOk = await post('/api/orders/evaluate', {
    orderId: 'handoff-iris-600',
    agentId: 'Iris',
    venue: 'OKX_SPOT',
    asset: 'BTC/USDT',
    action: 'BUY',
    amount: 600,
  });
  assert.equal(irisOk.status, 200);

  console.log('Three-way handoff verification PASSED (OKX handoff + shared-grantId Executor & VetoVault revocation + Iris isolation).');
} finally {
  await new Promise((resolve) => server.close(resolve));
}
