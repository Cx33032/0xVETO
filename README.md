# 0xVETO

A contributor can dispute their own line on an agent-prepared payout sheet before funds move. This starter models the review of one payout against previously agreed terms.

## Run locally

Use Node.js 20 or newer. No dependencies or credentials are required.

~~~sh
npm start
npm test
~~~

The demo proposes eight test units to the wrong recipient. Jia disputes the line, a coordinator corrects the destination, and Jia confirms the revised terms. The console prints each transition. Revision checks prevent approval of an outdated proposal.

## Scope

- `src/payout.js` implements the in-memory review state machine.
- `demo.js` runs the example with synthetic identities and addresses.
- `test/payout.test.js` exercises mismatches, role checks and stale or repeated approvals.

Actor names are supplied by the caller. Local confirmation is a workflow state, not a wallet signature or a payment receipt. No keys, funds or network calls are used.

## Next milestone for HARBOR

Bind each review to a wallet-authenticated beneficiary, chain ID, asset, payout ID and exact revision. Persist the reviewed terms and implement an ME Network settlement adapter with duplicate-payment protection. Verify a successful transfer using an independently queryable receipt before reporting settlement in the UI.
