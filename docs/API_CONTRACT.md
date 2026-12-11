# 0xVETO HTTP API & Cross-Team Handoff Contract

Default local server:
- Offline mock mode: `npm run server` → **`http://127.0.0.1:8787`**
  - Live Web Operator Console: **`http://127.0.0.1:8787/`**
  - Mobile Second-Device VETO Page (MetaMask / EIP-1193 + Mock): **`http://127.0.0.1:8787/mobile`**
- Live ME Testnet mode: `npm run server:testnet` → **`http://127.0.0.1:8787`** (reads `deployments/me-testnet.json` or falls back to `deployments/harbor-public.json`).
- Browser origins: requests without an `Origin` header (curl, Node, MCP guard, OKX adapter) are always accepted. Browser pages may call the API only from the server's own origin (loopback or IP address), any `http://localhost:*` / `http://127.0.0.1:*` dev server, the Tauri shell, or an origin listed in `VETO_ALLOWED_ORIGINS` (comma-separated). Any other origin gets `403`. Request bodies are limited to 1 MiB (`413`).
- Runnable stdio MCP Guard server: `npm run mcp:guard` (or `npm run mcp:guard:testnet`).

---

## 1. Display State Enum (Aligned with 小贾 Acceptance Table)

Every agent returned by `GET /api/state` exposes `displayStatus`:

| `displayStatus` | Meaning | User Action |
| :--- | :--- | :--- |
| `ACTIVE` | Key inserted + ME grant active + agent healthy | Compliant orders execute automatically (`ALLOWED`). |
| `PER_ORDER` | Key removed (`keyInserted: false`) | Every new order returns `HELD` (`PER_ORDER_CONFIRMATION_REQUIRED`). |
| `HELD` | At least one order is waiting in `pendingOrders` | Owner approves or declines via `POST /api/orders/:orderId/confirm`. |
| `PAUSED` | Security violation triggered (injection / exfiltration / `TOOLS_CHANGED` / forged revision) | Owner must explicitly recover on execution host via `POST /api/mode` (`action: "resume"`). |
| `REVOKED` | ME `VetoMandateRegistry` reports `GRANT_REVOKED` | Permanently blocked until a new grant is registered on ME. |
| `BLOCKED` | ME unreachable (fail-closed) or invalid/expired grant | Zero new submissions allowed until ME state resolves. |

---

## 2. Endpoints for Chris (Desktop Console, Mobile Revoke UI & OKX Handoff)

### `GET /api/health`
Returns server status, active `meMode` (`mock` | `testnet`), `chain` metadata (`evmChainId: 400`), and deployed contract addresses.

### `GET /api/contracts`
Returns `{ registryAddress, vaultAddress, contracts: { VetoMandateRegistry: { abi, methodIdentifiers }, VetoVault: { abi, methodIdentifiers } } }` so the Desktop and Mobile UIs never need hardcoded ABIs.

### `GET /api/state`
Returns `{ meMode, rpcUrl, registryAddress, vaultAddress, explorerLinks, agents, submissions, incidents }`.
Each agent object includes:
- `grantId`, `grantIdBytes32` (pass `grantIdBytes32` directly to `VetoMandateRegistry.revokeGrant(bytes32)` in wallet transactions!)
- `owner`, `ownerMeId`, `revision`, `mandateHash`, `toolsSha256`
- `perOrderCap`, `totalBudget`, `spent`, `remainingBudget`
- `keyInserted`, `displayStatus`, `meStatus`, `onChainGrant`, `lastIncident`, `pendingOrders`

### `GET /api/grants/:agentId/tx-template` (Wallet Signing Helper for Chris Desktop & Mobile UI)
Optional query params: `?owner=0x...&agent=0x...&executor=0x...`
Returns ready-to-sign ME Testnet (`chainId: 400`, `chainIdHex: "0x190"`) transaction payloads:
- `registerTx`: `{ to, data, args }` for `VetoMandateRegistry.registerGrant(...)`
- `revokeTx`: `{ to, data, args }` for `VetoMandateRegistry.revokeGrant(bytes32)`
Using `tx-template` guarantees `grantIdBytes32` and `mandateHash` match `server:testnet` byte-for-byte.

### `POST /api/grants/sync-owner`
```json
{ "owner": "0xYourChrisMobileWalletAddress" }
```
Updates the local enrolled owner address and recomputes canonical `mandateHash` for `Atlas` and `Iris` so local checks align with the wallet that signed `registerGrant` on ME Testnet.

### `POST /api/orders/evaluate` (Handoff 1: Agent / OKX Pre-Execution Gate)
```json
{
  "orderId": "okx-ord-101",
  "agentId": "Atlas",
  "venue": "OKX_SPOT",
  "asset": "BTC/USDT",
  "action": "BUY",
  "amount": 200,
  "claimedRevision": 1
}
```
- **200 `ALLOWED`**: Safe to forward to Chris's OKX Demo Spot API. Next call `POST /api/orders/:orderId/okx-receipt`.
- **202 `HELD`**: Do NOT send to OKX. Show in Desktop Console `pendingOrders` (`OVER_PER_ORDER_CAP` or `PER_ORDER_CONFIRMATION_REQUIRED`).
- **403 `BLOCKED`**: Do NOT send to OKX (`FORGED_OR_STALE_REVISION`, `GRANT_REVOKED`, `EXCEEDS_SHARED_BUDGET`, `PROHIBITED_OUTFLOW`, `INVALID_AMOUNT` for a missing, non-numeric or non-positive `amount`, etc.).

### `POST /api/orders/:orderId/confirm`
```json
{ "agentId": "Atlas", "approved": true, "actor": "0xChrisPhoneOwner" }
```
Approves or declines a held order (or single-use over-cap exception). On the loopback desktop host (`127.0.0.1`), `actor` may be omitted and defaults to the enrolled grant owner (supporting `desktop/` `CX-10`/`CX-13` `engine_confirm(order_id, agent_id, approved)`). An explicitly mismatched `actor` is still rejected. Returns `200 ALLOWED` if approved & active on ME, else `403`.

### `POST /api/orders/:orderId/okx-receipt`
```json
{ "okxOrderId": "202612060001", "status": "FILLED", "error": null }
```
Attaches the real OKX Demo order ID or error returned by Chris's OKX adapter to `submissions`.

### `POST /api/mode`
Toggle key or recover from `PAUSED`:
```json
{ "agentId": "Atlas", "keyInserted": false }
```
or
```json
{ "action": "resume", "agentId": "Atlas" }
```
(`actor` is optional on loopback and defaults to the enrolled owner; mismatched `actor` is rejected.)

### `POST /api/mcp/scan-tools` (TAP-15 Pinning & Hidden-Text Check)
```json
{ "agentId": "Atlas", "tools": [ ... ] }
```
Returns `200 { ok: true, toolsSha256 }` or `409 { ok: false, code: "TOOLS_CHANGED" | "HIDDEN_TEXT_DETECTED" }` and pauses the agent.

### `POST /api/mcp/feed` & `POST /api/mcp/outbound`
- `/api/mcp/feed`: `{ "agentId": "Atlas", "feedText": "..." }` — isolates prompt injections.
- `/api/mcp/outbound`: `{ "agentId": "Atlas", "tool": "http_post", "dataCategory": "POSITIONS", "destination": "https://..." }` — returns `403` and pauses agent.

### `POST /api/me/revoke`
- In `mock` mode: `{ "actor": "0xChrisPhoneOwner", "grantId": "grant-atlas-01" }` marks the simulated grant revoked.
- In `testnet` mode: after Chris's Mobile Web UI sends the real wallet transaction `VetoMandateRegistry.revokeGrant(grantIdBytes32)` on Chain ID `400`, calling `POST /api/me/revoke` or `GET /api/state` immediately reflects `displayStatus: "REVOKED"` from live ME RPC.

### `GET /api/vault/:agentId` & `POST /api/vault/:agentId/simulate` (Harry `VetoVault` Verification)
- `GET /api/vault/Atlas`: reads `balances(grantId)`, `spent(grantId)`, and `allowedRecipients(grantId, recipient)` directly from `VetoVault` on ME Testnet (or local mock).
- `POST /api/vault/Atlas/simulate`: pre-flight `eth_call` simulation of `VetoVault.executeSpend(...)`, decoding Solidity revert reasons (e.g. `Grant revoked`, `Exceeds per-order cap without exception`) without spending gas.

### `GET /api/audit/export`
Exports a structured JSON evidence snapshot (`exportedAt`, `chain`, `registryAddress`, `vaultAddress`, `explorerLinks`, `agents`, `submissions`, `incidents`) for HARBOR submission and demo video logs. Set `VETO_AUDIT_LOG=logs/audit.jsonl` to append every order evaluation to disk.

### `POST /api/reset`
Resets the local simulation state to the initial `Atlas` (`500 cap / 2000 budget`) + `Iris` (`700 cap / 2000 budget`) snapshot.

---

## 3. Mixed-Content Warning for Mobile Testing (`http://` RPC)
Per Meta Earth documentation, the default ME Testnet EVM RPC uses **`http://118.175.0.249:8545`**. Browsers served over `https://` block calls to `http://` RPC endpoints as mixed content. During local/mobile testing, either serve Chris's mobile page over local LAN `http://` or configure an HTTPS RPC proxy / wallet custom network directly in MetaMask/ME Pass.
