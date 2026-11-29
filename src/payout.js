// A single payout line. Identity and reference terms are trusted demo inputs.
export function createPayout(reference, proposal) {
  function terms(value) {
    if (!value || typeof value.recipient !== 'string' || !value.recipient.trim() ||
        !Number.isSafeInteger(value.amount) || value.amount <= 0) {
      throw new Error('Expected a recipient and a positive integer amount');
    }
    return { recipient: value.recipient, amount: value.amount };
  }
  const expected = terms(reference);
  const owner = reference.owner;
  if (typeof owner !== 'string' || !owner.trim()) throw new Error('Missing owner');
  let current = terms(proposal);
  let status = 'pending';
  let revision = 1;
  const history = [];
  const view = () => structuredClone({ owner, expected, current, revision, status, history });

  function act(actor, action, seenRevision, replacement) {
    if (seenRevision !== revision) throw new Error('Review the latest revision');
    if (action === 'correct') {
      if (actor !== 'coordinator' || status !== 'disputed') throw new Error('Correction unavailable');
      current = terms(replacement);
      status = 'pending';
    } else {
      if (actor !== owner || status !== 'pending') throw new Error('Owner review unavailable');
      if (action === 'dispute') status = 'disputed';
      else if (action === 'confirm') {
        if (current.recipient !== expected.recipient || current.amount !== expected.amount)
          throw new Error('Payout differs from agreed terms');
        status = 'confirmed';
      } else throw new Error('Unknown action');
    }
    history.push({ actor, action, revision, terms: { ...current } });
    revision++;
    return view();
  }
  return { view, act };
}
