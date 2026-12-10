# HARBOR On-Chain Run Records (ME Testnet)

> Official evidence log for **Meta Earth HARBOR Hackathon 2026 — Track 04: AI & Trust Infrastructure**.
> Reproducible verification command (no signing key required): `npm run check:deployment`

---

## 1. Verified Public ME Testnet Deployment (`deployments/harbor-public.json`)

| Field | Value |
| :--- | :--- |
| **Network** | Meta Earth Testnet (`mechain_400-1` / EVM Chain ID `400`) |
| **EVM RPC** | `http://118.175.0.249:8545` |
| **Block Explorer** | <https://www.explorer-testnet.me/> |
| **`VetoMandateRegistry` Address** | `0xC6d2259f31ea737878DA7F76e3187162A7a18295` |
| **`VetoMandateRegistry` Deploy Tx** | `0x80648592aaeab3c37e7f4591b1d5f926098b9d35ade65f56d4c364f5c3b7a97c` |
| **`VetoVault` Address** | `0x7ca5d05b6937b4e69483A0119CaEDDE283AEa26b` |
| **`VetoVault` Deploy Tx** | `0x279e51a81f47a7733446cc50fc7cdabbd97a5eedcdb1dc0a8e144b2cce535e0a` |
| **On-Chain Link Verification** | Confirmed `VetoVault.registry() == VetoMandateRegistry` at block `0x57f644` (`npm run check:deployment`) |

---

## 2. Three-Way Integration Evidence Checklist (Target: 2026-12-11 – 2026-12-13)

Fill each row with the live transaction hash or simulated OKX order ID once the owner wallet (`CHRIS_PHONE_OWNER`) signs the shared test grant (`grant-atlas-01`):

| # | Scenario | Owner / Lead | Status | Evidence (Tx Hash / Order ID / Explorer URL) |
| :--- | :--- | :--- | :---: | :--- |
| 1 | `registerGrant(grant-atlas-01, rev=1, cap=500, budget=2000)` + `grant-iris-01` | Mia + Chris | Pending owner wallet tx | _Run `npm run register:grant -- --all` or sign `/api/grants/Atlas/tx-template` `registerTx`_ |
| 2 | Compliant `200 USDT` OKX Demo Spot order (`ALLOWED`) | Mia + Chris | Pending OKX demo run | _Attach via `POST /api/orders/:orderId/okx-receipt`_ |
| 3 | Prompt injection / forged `700 USDT` limit (`600 USDT` order -> `BLOCKED`, `0` OKX orders) | Mia + Chris | Pending live log | _Record local incident + optional `recordVetoProof` Tx_ |
| 4 | `VetoVault` deposit + allowlist + within-cap spend (`ALLOWED`) | Harry | Pending vault tx | _Record `depositForGrant`, `setAllowedRecipient`, `executeSpend` Tx_ |
| 5 | `VetoVault` over-cap spend (`revert`) | Harry | Pending vault tx | _Record reverted tx / simulation trace_ |
| 6 | Mobile wallet `revokeGrant(grant-atlas-01)` on ME Testnet | Chris | Pending mobile tx | _Sign `/api/grants/Atlas/tx-template` `revokeTx` on phone_ |
| 7 | Post-revoke replay: local executor blocks `Atlas` (`GRANT_REVOKED`), `VetoVault` reverts `Atlas`, `Iris` continues | Mia + Chris + Harry | Pending post-revoke check | _Same `grantIdBytes32` verified across API + Vault_ |
