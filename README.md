# 0xVETO

> **Your agent trades. You hold the veto.**
>
> **Meta Earth HARBOR Hackathon 2026 — Track 04: AI & Trust Infrastructure**

0xVETO is an owner-controlled security firewall for personal trading agents. Keep using your existing trading agent (such as an OKX MCP agent or wallet bot) while enforcing **two deterministic boundaries** before any order or signature executes:

1. **Local MCP & Signer Boundary**: Isolates exchange API secrets and wallet signing keys away from the LLM/agent runtime, blocks prompt injections, TAP-15 silent MCP tool tampering (`TOOLS_CHANGED` / hidden Unicode), and unauthorized position exfiltration, and enforces per-order caps, shared budgets, and single-use exceptions.
2. **ME Network Trust Boundary (`contracts/` + `src/me-rpc-adapter.js`)**: Anchors signed mandate versions (`grantRevision` + `mandateHash`, incorporating optional `toolsSha256`), enforces on-chain spend caps and recipient allowlists in `VetoVault.sol`, supports cross-device revocation from a second device, and records privacy-preserving incident proof hashes.

---

## Architecture (4 Modules)

### Connect the desktop console to the HARBOR testnet deployment

With Node 20+, run `npm run check:deployment`, then `npm run server:testnet`.
In a second terminal run `npm run check:console`. These commands require no signing key.
The public addresses and deployment transaction hashes are in
[`deployments/harbor-public.json`](deployments/harbor-public.json).
A local `deployments/me-testnet.json` takes precedence for teams testing a separate deployment.
The console check reads health, contract ABIs and live grant status through the HTTP API.
Until the owner registers the matching grant, expect `BLOCKED / GRANT_NOT_FOUND`.
Use `npm run server` with the default configuration for the offline mock demo.

| Module | Location | Responsibility |
| :--- | :--- | :--- |
| **1. MCP Guard** | `src/mcp-guard.js` | Verifies canonical TAP-15 `toolsSha256` & invisible Unicode characters, filters feed prompt injections, and blocks outbound MCP exfiltration. |
| **2. Local Policy Signer & HTTP API** | `src/mandate.js`, `src/executor.js`, `src/server.js` | Isolates execution credentials, maintains shared budgets & idempotent retries, verifies ME state before every order, and exposes HTTP APIs (`:8787`) for the Desktop Console, OKX handoff, and Mobile UI. |
| **3. ME Trust Contracts & RPC** | `contracts/VetoMandateRegistry.sol`, `contracts/VetoVault.sol`, `src/me-rpc-adapter.js` | Anchors `grantRevision` + `mandateHash`, enforces on-chain wallet spend limits (`VetoVault`), processes cross-device `revokeGrant`, and queries live ME Testnet (`chainId 400`) via `eth_call`. |
| **4. Product Docs & Interactive Demo** | `docs/PRODUCT_HANDBOOK.md`, `docs/interactive/0xVETO.html` | Plain-language architecture manual with 4-swimlane SOP diagrams plus an offline interactive browser walkthrough. |

---

## Quick Start (Zero npm Dependencies)

Requires **Node.js 20+** (`v24.19.0` verified).

```sh
# 1. Run deterministic end-to-end simulation
npm start

# 2. Run automated unit & HTTP API tests
npm test

# 3. Start local HTTP API + live Web Operator Console (http://127.0.0.1:8787/), Mobile VETO (/mobile), judge showcase (/showcase) & 1080p motion deck (/motion)
npm run server

# 4. Run the Utility vs. Security evaluation benchmark & three-way handoff check
npm run eval
npm run verify:handoff
```

### Smart Contract Build, Tests & ME Testnet Deployment (Foundry)

Requires [Foundry](https://getfoundry.sh/) (`forge` / `cast`, configured in `foundry.toml` with **Paris EVM `0.8.20`** for ME Testnet compatibility):

```sh
# Run Solidity unit tests (VetoMandateRegistry + VetoVault)
forge test -vv

# Build contracts and refresh abi/*.json
forge build
npm run export:abi

# Deploy to ME Testnet (http://118.175.0.249:8545, chainId 400)
cp .env.example .env   # Fill DEPLOYER_PRIVATE_KEY (never commit .env!)
npm run deploy:testnet
npm run register:grant

# Run the automated 7-step live Chain 400 E2E verification & append tx hashes to docs/RUN_RECORDS.md
npm run e2e:testnet -- --write-records
```

---

## Documentation Index

- **HTTP API & Frontend/OKX Handoff Contract**: [docs/API_CONTRACT.md](docs/API_CONTRACT.md)
- **HARBOR Testnet Run Records**: [docs/RUN_RECORDS.md](docs/RUN_RECORDS.md)
- **Utility vs. Security Evaluation Report**: [docs/EVALUATION_REPORT.md](docs/EVALUATION_REPORT.md)
- **English Product Handbook & 4-Swimlane SOP**: [docs/PRODUCT_HANDBOOK.md](docs/PRODUCT_HANDBOOK.md)
- **中文产品手册与设计对照**: [docs/PRODUCT_HANDBOOK_ZH.md](docs/PRODUCT_HANDBOOK_ZH.md)
- **中文 6 人协同 Workflow（12/6–12/21）**: [docs/TEAM_WORKFLOW_ZH.md](docs/TEAM_WORKFLOW_ZH.md)
- **ME Network Integration Guide**: [docs/ME_INTEGRATION.md](docs/ME_INTEGRATION.md)
- **HARBOR Submission Pack (English Form Copy)**: [docs/HARBOR_SUBMISSION_PACK.md](docs/HARBOR_SUBMISSION_PACK.md)
- **Demo Video Storyboard, Script & SRT Subtitles**: [docs/DEMO_VIDEO_SCRIPT.md](docs/DEMO_VIDEO_SCRIPT.md) & [docs/demo-motion.html](docs/demo-motion.html)
- **HARBOR Submission Checklist**: [docs/HARBOR_SUBMISSION_CHECKLIST.md](docs/HARBOR_SUBMISSION_CHECKLIST.md)
- **Interactive PRD & Walkthrough**: open `docs/interactive/0xVETO.html` in a browser (preview in `docs/interactive/Preview.gif`)

---

## Scope Disclosure & Commit History

- Commit `8252c7f` (2026-11-29) bootstrapped an early contributor payout prototype before the team pivoted to the personal trading-agent security firewall in Track 04.
- `npm start` and `npm test` validate the Node.js engine, TAP-15 tool pinning, HTTP API, and ABI encoding offline; `forge test` validates all Solidity invariants locally. Live ME Testnet (`mechain_400-1` / EVM Chain ID `400`, RPC `http://118.175.0.249:8545`) deployment and OKX Demo Spot integration are orchestrated via `scripts/deploy-me-testnet.mjs`, `ME_MODE=testnet`, and Chris's OKX MCP adapter.
