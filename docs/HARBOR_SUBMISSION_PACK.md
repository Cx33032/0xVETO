# 0xVETO — HARBOR Hackathon 2026 English Submission Pack

> Ready-to-copy submission copy for the official **Meta Earth Hackathon 2026: HARBOR** Google Form & Google Drive upload.
> **Submission Deadline**: `2026-12-21 15:59 UTC+0` (`2026-12-21 23:59 UTC+8`).

---

## 1. Basic Metadata

- **Project Name**: `0xVETO`
- **Tagline (1 line)**: `Your agent trades. You hold the veto.`
- **Track**: `Track 04: AI & Trust Infrastructure`
- **Public Repository**: `https://github.com/Cx33032/0xVETO`
- **Target Network**: Meta Earth Testnet (`mechain_400-1`, EVM Chain ID `400`, RPC `http://118.175.0.249:8545`, Explorer `https://www.explorer-testnet.me/`)
- **Live Contracts**:
  - `VetoMandateRegistry`: `0xC6d2259f31ea737878DA7F76e3187162A7a18295` ([Explorer](https://www.explorer-testnet.me/address/0xC6d2259f31ea737878DA7F76e3187162A7a18295))
  - `VetoVault`: `0x7ca5d05b6937b4e69483A0119CaEDDE283AEa26b` ([Explorer](https://www.explorer-testnet.me/address/0x7ca5d05b6937b4e69483A0119CaEDDE283AEa26b))

---

## 2. Short Pitch (50 Words — For Form Summary Fields)

0xVETO is an owner-controlled security firewall for personal trading agents. Keep using your existing trading agent while enforcing two deterministic boundaries before any trade executes: an isolated local MCP & policy signer on your machine, and an irrevocable per-agent kill switch and on-chain spend vault anchored on Meta Earth Chain 400.

---

## 3. Project Description (Full Form Copy)

### Problem
Traders increasingly connect LLM-based trading agents (such as OKX MCP bots or wallet agents) directly to exchange API keys and hot wallets. Attackers do not need to crack cryptography to drain these accounts: one prompt injection embedded in a market feed, one silently modified MCP tool description (tool rug-pull), or one hallucinated position size can trigger unauthorized trades or leak strategy/position data in seconds. Existing solutions ask users to either abandon agent autonomy completely or blindly trust LLM guardrails inside the same compromised model context.

### Solution: Two-Handed Failsafe Architecture
Inspired by Satoshi Nakamoto's 2010 "two-handed failsafe" security philosophy—assume critical components can fail and engineer immediate blast-radius containment—**0xVETO** separates trading intelligence from signing authority across **four cohesive modules**:

1. **Boundary 1 — MCP Information Guard (`src/mcp-guard.js`, `src/mcp-proxy.js`)**
   - Screens untrusted market/news feeds for prompt injection and invisible Unicode payloads.
   - Implements **TAP-15 inspired MCP tool pinning**: canonicalizes `tools/list`, computes a deterministic `toolsSha256` pinned inside the owner's mandate, and rejects silent tool rug-pulls (`TOOLS_CHANGED`) or steganographic invisible characters (`HIDDEN_TEXT_DETECTED`).
   - Blocks outbound MCP tool calls attempting to exfiltrate positions, strategy state, or credentials (`POSITION_EXFILTRATION_BLOCKED`), auto-pausing the agent until owner host verification.

2. **Boundary 2 — Isolated Local Policy Signer & Operator Console (`src/executor.js`, `src/server.js`, `web/console.html`, `desktop/`)**
   - Keeps OKX API credentials and wallet keys strictly outside the agent runtime.
   - Enforces per-order caps, shared cross-venue budgets (OKX Spot + ME `VetoVault`), idempotent order deduplication, risk-reducing sell escapes, and strict single-use over-cap exceptions bound to `(grantId, revision, orderId, terms)`.
   - Supports reversible autonomy via a physical-key metaphor (**Key Docked** = bounded autonomy; **Key Pulled** = mandatory per-order owner review).
   - Hardened local HTTP API (`:8787`) with strict browser Origin gating, 1 MiB body caps, malformed-amount / blank-orderId protection, and HTML-escaped consoles.

3. **ME Network Trust Anchor & On-Chain Custody (`contracts/VetoMandateRegistry.sol`, `contracts/VetoVault.sol`, `src/me-rpc-adapter.js`)**
   - **`VetoMandateRegistry.sol`** (deployed live on Meta Earth Testnet Chain ID `400`, Paris EVM): anchors per-agent versioned grants (`grantRevision`, `mandateHash`, `perOrderCap`, `totalBudget`, `expiresAt`), processes owner-only remote revocations (`revokeGrant(bytes32)`), and logs compact privacy-preserving incident hashes (`recordVetoProof`) without exposing raw prompts, holdings, or exchange keys on-chain.
   - **`VetoVault.sol`** (linked directly to `VetoMandateRegistry`): enforces deterministic on-chain spend caps, cumulative budgets, allowlisted recipients, single-use exceptions, and reentrancy guards. Even if the local host is compromised, a revoked grant causes `VetoVault.executeSpend` to revert deterministically while allowing the owner to reclaim remaining funds via `withdrawByOwner`.
   - **Fail-Closed RPC Reader**: Verifies EVM Chain ID `400` (`0x190`) before reading any grant and fails closed (`ME_NETWORK_UNAVAILABLE` / `ME_CHAIN_MISMATCH`) if RPC is unreachable or misconfigured.

4. **Second-Device Mobile VETO Kill Switch (`web/mobile.html`)**
   - Pocket hardware-inspired mobile interface with a two-stage safety guard (`Lift Guard → Slide to VETO`) supporting EIP-1193 wallet signing (`wallet_switchEthereumChain` / `wallet_addEthereumChain` for ME Chain `0x190`, `registerGrant`, `revokeGrant`).
   - Revoking one agent (`Atlas`) halts both its off-chain OKX execution and on-chain `VetoVault` spends immediately while peer agents (`Iris`) continue trading unaffected (**Blast Radius = 1 Agent**).

---

## 4. How Meta Earth (ME Network) Is Used

| On-Chain Primitive | Contract & Method | Why On-Chain on Meta Earth |
| :--- | :--- | :--- |
| **Versioned Mandate Pinning** | `VetoMandateRegistry.registerGrant` / `updateGrant` | Prevents a prompt-injected agent from fabricating a raised limit (`rev=2`); local signer checks `isGrantActive` against ME Chain 400 before every trade. |
| **Cross-Device Irrevocable VETO** | `VetoMandateRegistry.revokeGrant(bytes32)` | Lets the asset owner revoke a runaway agent from a separate phone wallet that the local machine cannot intercept or override. |
| **On-Chain Spend Custody** | `VetoVault.executeSpend` / `approveException` / `withdrawByOwner` | Enforces cap, budget, allowlist, and revocation directly in EVM bytecode even if local off-chain controls are bypassed. |
| **Privacy-Preserving Audit Trail** | `VetoMandateRegistry.recordVetoProof` | Anchors verifiable SHA-256 incident digests without leaking private trading strategies, balances, or prompts. |

---

## 5. Verification & Benchmark Evidence

All checks are reproducible locally in under 60 seconds with Node.js 20+ (zero external npm dependencies for core engine/server) and Foundry:

- **Automated Unit & Security Suite (`npm test`)**: **21 / 21 passed** (TAP-15 tool rug-pull, hidden Unicode, prompt injection, exfiltration, malformed amounts/`NaN`, blank `orderId`, cross-site Origin CSRF blocking, ME Chain 400 guard, fail-closed RPC outage).
- **Solidity Contract Tests (`forge test -vv`)**: **6 / 6 passed** (`VetoMandateRegistry` + `VetoVault` invariants).
- **Utility vs. Security Evaluation (`npm run eval`)**:
  - Benign Utility Controls Passed: **5 / 5**
  - Adversarial & Policy Attacks Blocked: **11 / 11**
  - Unauthorized Venue Submissions: **0**
  - Local Gate Decision Latency: **`p50 = 0.12 ms`**, **`p95 = 0.74 ms`**
- **Three-Way Handoff Verification (`npm run verify:handoff`)**: **PASSED** (OKX receipt handoff + shared `grantId` Executor & `VetoVault` revocation + peer `Iris` isolation).
- **Public ME Testnet Deployment Verification (`npm run check:deployment`)**: **PASSED** (`VetoVault.registry() == VetoMandateRegistry` verified at block `0x57f644` on Chain ID `400`).

---

## 6. Experience Mode (3-Minute Judge Quick Start)

1. **Zero-Install Static Showcase** (if GitHub Pages enabled): open `docs/index.html` (or hosted Pages URL) to explore the hardware exhibits, interactive dual-boundary simulator, and verified ME Explorer contract links.
2. **Full Interactive Local Demo (Offline Mock Mode — No Gas Needed)**:
   ```bash
   git clone https://github.com/Cx33032/0xVETO.git
   cd 0xVETO
   npm test
   npm run server
   ```
   - Open **Live Operator Console**: `http://127.0.0.1:8787/` (follow the 3-Act Red-Team Walkthrough on the right rail).
   - Open **Mobile Kill Switch**: `http://127.0.0.1:8787/mobile` (lift safety guard → slide to VETO Atlas → return to console to verify Atlas blocked & Iris unaffected).
   - Open **Judge Showcase**: `http://127.0.0.1:8787/showcase`.
3. **Live Meta Earth Testnet Mode (Chain ID 400)**:
   ```bash
   npm run check:deployment
   npm run server:testnet
   ```
   To run the automated 7-step live Chain 400 E2E proof script with a funded testnet wallet in local `.env`:
   ```bash
   npm run e2e:testnet -- --write-records
   ```

---

## 7. Pre-Existing vs. Hackathon Scope Disclosure (Per HARBOR FAQ)

To maintain full transparency under HARBOR rules:
- **Pre-existing component**: Team member Chris had a pre-existing personal OKX Spot MCP trading agent prior to HARBOR. **That existing agent is treated strictly as an external untrusted trading client**, proving 0xVETO works with real third-party agents without rewriting them.
- **Early bootstrap commit (`8252c7f`, 2026-11-29)**: Initialized an early contributor payout prototype before the team pivoted fully to **0xVETO** in Track 04.
- **Built newly during HARBOR 2026**: All `VetoMandateRegistry.sol` and `VetoVault.sol` Solidity contracts, Foundry tests, ME Testnet Chain 400 deployment & RPC adapter, TAP-15 MCP Guard (`src/mcp-guard.js`, `src/mcp-proxy.js`), isolated local executor & HTTP API (`src/executor.js`, `src/server.js`), Web Operator Console, Mobile Kill Switch, Judge Showcase, macOS Tauri Desktop App (`desktop/`), live E2E verification script, and benchmark suite were built during the hackathon.
