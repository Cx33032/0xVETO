import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyDeployment } from '../src/deployment-check.js';

const manifest = { evmChainId: 400, rpcUrl: 'http://localhost', registryAddress: '0x' + '1'.repeat(40), vaultAddress: '0x' + '2'.repeat(40) };
const results = { eth_chainId: '0x190', eth_blockNumber: '0x123', eth_getCode: '0x60', eth_call: '0x' + '0'.repeat(24) + '1'.repeat(40) };
function mock(overrides = {}) {
  return async (_, { body }) => {
    const { method, params } = JSON.parse(body);
    if (method === 'eth_call' || method === 'eth_getCode') assert.equal(params.at(-1), '0x123');
    return { ok: true, json: async () => ({ result: { ...results, ...overrides }[method] }) };
  };
}
test('deployment check verifies both contracts and their link at one block', async () => {
  assert.equal((await verifyDeployment(manifest, mock())).block, '0x123');
});
for (const [field, value, error] of [['eth_chainId', '0x1', /chain 400/], ['eth_getCode', '0x', /No contract/], ['eth_call', '0x', /does not match/]]) {
  test('deployment check rejects unexpected ' + field, async () => {
    await assert.rejects(verifyDeployment(manifest, mock({ [field]: value })), error);
  });
}
