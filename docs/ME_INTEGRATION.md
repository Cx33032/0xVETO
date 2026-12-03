# Meta Earth (ME Network) Integration Guide

This guide aligns 0xVETO with the verified interfaces in `openmetaearth/me-docs` and `openmetaearth/meta-earth-js-sdk`.

## 1. Verified Network Parameters (Testnet)
- **Cosmos / ME Hub Chain ID**: `mechain_400-1` (native token `MEC`, base unit `umec`, 8 decimals)
- **Testnet Block Explorer**: <https://www.explorer-testnet.me/>
- **EVM JSON-RPC (default in `meta-earth-js-sdk`)**: `http://118.175.0.249:8545`
- **EVM Chain ID**: `400`
- **SDK Package**: `meta-earth-js-sdk` (`npm install meta-earth-js-sdk`)

> Note: Browser frontends served over HTTPS cannot call an `http://` RPC URL directly due to mixed-content rules; proxy the JSON-RPC or run the UI locally during testnet demos.

## 2. How 0xVETO Uses ME Capabilities

| Capability | ME Primitive / Contract | 0xVETO Usage |
| :--- | :--- | :--- |
| **Owner Identity Verification** | `sdk.identity.getMeIdByAddress` / `getMeIdBySubAccount` / `bindSubAccount` | Displays whether the mandate signer wallet (`me1...` / `0x...`) is linked to a verified ME ID, mapping human veto authority across devices. |
| **Mandate Versioning & Revocation** | `contracts/VetoMandateRegistry.sol` (`registerGrant`, `updateGrant`, `revokeGrant`) | Stores canonical `revision`, `mandateHash`, `perOrderCap`, `totalBudget`, and `revoked` on ME Testnet (`chainId 400`). |
| **On-Chain Spend Enforcement** | `contracts/VetoVault.sol` (`executeSpend`, `approveException`) | Holds wallet-path test `MEC` in escrow; rejects unallowlisted recipients, over-cap amounts, stale revisions, and revoked grants directly in contract execution. |
| **Privacy-Preserving Incident Proof** | `VetoMandateRegistry.recordVetoProof` | Logs compact incident digests (`boundary`, `ruleCode`, `incidentHash`) on ME without exposing raw prompts, holdings, or order amounts. |

## 3. Minimal `meta-earth-js-sdk` Call Flow

```ts
import { MetaEarthSDK } from 'meta-earth-js-sdk';

const sdk = new MetaEarthSDK({
  config: {
    network: 'testnet',
    evmRpcUrl: 'http://118.175.0.249:8545',
    evmChainId: 400,
  },
});

await sdk.initialize();

// 1. Optional ME ID lookup for owner accountability
const meAddr = sdk.wallet.convert0xToMeAddress(ownerEvmAddress);
const identity = await sdk.identity.getMeIdByAddress(meAddr);

// 2. Deploy VetoMandateRegistry & VetoVault bytecode via sdk.contract.deployEvmContract
// 3. Call registerGrant / revokeGrant / isGrantActive via sdk.contract.executeEvmContract & queryEvmContract
```

## 4. Run Records Checklist (Required by HARBOR)
Before submitting on **2026-12-21**, record real testnet evidence in `docs/RUN_RECORDS.md`:
1. `VetoMandateRegistry` contract address & deploy Tx hash
2. `VetoVault` contract address & deploy Tx hash
3. Grant registration Tx (`500 USDT` equivalent cap)
4. Allowed `VetoVault.executeSpend` Tx + reverted over-cap Tx (`600 > 500`)
5. Phone `revokeGrant` Tx + blocked replay evidence
6. Optional `recordVetoProof` Tx from an intercepted attack
