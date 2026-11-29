import test from 'node:test';
import assert from 'node:assert/strict';
import { createPayout } from '../src/payout.js';
const agreed = { owner: 'Jia', recipient: 'demo:jia', amount: 8 };

test('a changed recipient or amount blocks confirmation', () => {
  for (const change of [{ recipient: 'demo:other' }, { amount: 7 }]) {
    const line = createPayout(agreed, { ...agreed, ...change });
    assert.throws(() => line.act('Jia', 'confirm', 1), /agreed terms/);
    assert.equal(line.view().revision, 1);
  }
});

test('dispute, correction, fresh owner review and single confirmation', () => {
  const line = createPayout(agreed, { ...agreed, amount: 2 });
  assert.throws(() => line.act('Chris', 'dispute', 1), /Owner/);
  line.act('Jia', 'dispute', 1);
  assert.throws(() => line.act('Jia', 'confirm', 2), /unavailable/);
  line.act('coordinator', 'correct', 2, agreed);
  assert.throws(() => line.act('Jia', 'confirm', 1), /revision/);
  assert.equal(line.act('Jia', 'confirm', 3).status, 'confirmed');
  assert.throws(() => line.act('Jia', 'confirm', 4), /unavailable/);
  assert.equal(line.view().history.length, 3);
});
