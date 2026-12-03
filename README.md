# 0xVETO

> **Your agent trades. You hold the veto.**
>
> **Meta Earth HARBOR Hackathon 2026 — Track 04: AI & Trust Infrastructure**

0xVETO is an owner-controlled security firewall for personal trading agents. Keep using your existing trading agent (such as an OKX MCP agent or wallet bot) while enforcing **two deterministic boundaries** before any order or signature executes:

1. **Local MCP & Signer Boundary**: Isolates exchange API secrets and wallet signing keys away from the LLM/agent runtime, blocks prompt-injection overrides and unauthorized position exfiltration, and enforces per-order caps, shared budgets, and single-use exceptions.
2. **ME Network Trust Boundary (`contracts/` + `meta-earth-js-sdk`)**: Anchors signed mandate versions (`grantRevision` + fingerprint), links human veto authority to **ME ID**, enforces on-chain spend caps and recipient allowlists in `VetoVault.sol`, supports cross-device revocation from a second device, and records privacy-preserving incident proof hashes.

---

## Architecture (4 Modules)

| Module | Location | Responsibility |
| :--- | :--- | :--- |
| **1. MCP Guard** | `src/mcp-guard.js` | Scans external market feeds for prompt injections and blocks outbound MCP tool calls that exfiltrate positions, strategies, or secrets. |
| **2. Local Policy Signer** | `src/mandate.js`, `src/executor.js` | Isolates execution credentials, maintains shared budgets & idempotent retries, switches between *Autonomous* and *Per-Order* modes, and checks ME before submitting. |
| **3. ME Trust Contracts** | `contracts/VetoMandateRegistry.sol`, `contracts/VetoVault.sol` | Anchors `grantRevision` + `mandateHash`, executes on-chain wallet spend containment (`VetoVault`), processes cross-device `revokeGrant`, and logs compact `VetoProof` digests. |
| **4. Product Docs & Interactive Demo** | `docs/PRODUCT_HANDBOOK.md`, `docs/interactive/0xVETO.html` | Plain-language architecture manual with 4-swimlane SOP diagrams plus an offline interactive browser walkthrough. |

---

## Documentation Index

- **English Product Handbook & 4-Swimlane SOP**: [docs/PRODUCT_HANDBOOK.md](docs/PRODUCT_HANDBOOK.md)
- **中文产品手册与 HARBOR 18 天协同方案**: [docs/PRODUCT_HANDBOOK_ZH.md](docs/PRODUCT_HANDBOOK_ZH.md)
- **ME Network Integration Guide**: [docs/ME_INTEGRATION.md](docs/ME_INTEGRATION.md)
- **HARBOR Submission Checklist**: [docs/HARBOR_SUBMISSION_CHECKLIST.md](docs/HARBOR_SUBMISSION_CHECKLIST.md)
- **Interactive PRD & Walkthrough**: open `docs/interactive/0xVETO.html` in a browser (animated preview in `docs/interactive/Preview.gif`)

---

## Run Locally (Zero Dependencies)

Requires **Node.js 20+** (`v24.19.0` verified).

```sh
npm start
npm test
```

- `npm start` (`demo.js`) walks through:
  1. Registering signed mandates for `Atlas` (`500 USDT` cap, `2,000 USDT` shared budget) and `Iris` (`700 USDT` cap) on the simulated ME Registry.
  2. Allowing a compliant `200 USDT` OKX Spot buy (`1,800 USDT` remaining).
  3. Catching a malicious feed claiming `"limit raised to 700 USDT"` and blocking a forged `600 USDT` execution attempt against ME `revision 1`, pausing `Atlas`, and recording a privacy-preserving `VetoProof` digest.
  4. Executing remote revocation on ME Network, blocking `Atlas` on both OKX and `VetoVault` paths while `Iris` continues unaffected.
- `npm test` (`test/veto.test.js`) exercises dual-boundary protection, outbound exfiltration blocking, single-use exceptions, retry deduplication, cross-venue shared budgets, reduce-only exits, key removal, ME outage fail-closed behavior, and remote revocation.

---

## Scope Disclosure & Commit History

- Commit `8252c7f` (2026-11-29) bootstrapped an early contributor payout prototype before the team pivoted to the personal trading-agent security firewall in Track 04.
- Current Node.js execution (`src/`, `demo.js`) runs deterministically offline with a simulated `MeNetworkAdapter` matching the interfaces in `contracts/` (`pragma solidity ^0.8.20`). Connecting live ME Testnet (`mechain_400-1` / EVM Chain ID `400`, RPC `http://118.175.0.249:8545`) and the existing OKX MCP Agent is tracked in [docs/ME_INTEGRATION.md](docs/ME_INTEGRATION.md) and [docs/HARBOR_SUBMISSION_CHECKLIST.md](docs/HARBOR_SUBMISSION_CHECKLIST.md).
