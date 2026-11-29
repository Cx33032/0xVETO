import { createPayout } from './src/payout.js';

const agreed = { owner: 'Jia', recipient: 'demo:jia', amount: 8 };
const payout = createPayout(agreed, { recipient: 'demo:other', amount: 8 });
console.log('0xVETO | Local simulation | No funds or wallet connection');
console.log('Agreed:', payout.view().expected, 'Proposed:', payout.view().current);
for (const [actor, action, replacement] of [
  ['Jia', 'dispute'], ['coordinator', 'correct', agreed], ['Jia', 'confirm']
]) {
  const next = payout.act(actor, action, payout.view().revision, replacement);
  console.log(actor, action, '=>', next.status, next.current);
}
console.log('Confirmed locally. Settlement adapter pending.');
