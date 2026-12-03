# HARBOR Submission Checklist & Official Alignment

Official reference: <https://www.mec.me/en-US/hackathon/harbor>
Submission deadline: **2026-12-21 15:59 UTC+0** (**2026-12-21 23:59 UTC+8**)

## 1. Mandatory Eligibility Rules
- [ ] All team members completed **Advanced ME ID Verification** in ME Pass and match the registered team roster.
- [ ] Submit using the exact **Team Name** and **Team Captain ME ID** used at registration.
- [ ] **All submission materials must be in English.**
- [ ] At least one core functional feature executes natively on **ME Network**.
- [ ] Because Chris has a pre-existing OKX MCP Agent, **explicitly document pre-existing code vs. new hackathon commits** in `Project Description` and commit history (per HARBOR FAQ).

## 2. Five Required Deliverables
- [ ] **Project Description**: Target users, problem solved, 4-module architecture, and ME access methods (`VetoMandateRegistry`, `VetoVault`, `meta-earth-js-sdk`).
- [ ] **Code Repository**: Public URL (`https://github.com/mia03ther/0xVETO`), final commit hash, and reproducible local run instructions.
- [ ] **Demo Video (3–5 min)**: English narration or English subtitles showing:
  1. 30-second problem + 4-swimlane architecture overview (with 2D/3D USB-C key concept animation).
  2. Signing a `500 USDT` mandate anchored on ME Network.
  3. Normal `200 USDT` OKX trade passing.
  4. Prompt-injection attack (`700 USDT` forged claim / `600 USDT` trade + MCP position exfiltration) blocked locally and recorded on ME.
  5. Phone VETO transaction on ME Network → next order & `VetoVault` spend rejected immediately while peer agent `Iris` continues.
- [ ] **Experience Mode**: Either a hosted online demo link (with static + testnet interaction) or 3-minute local setup commands (`npm start` / `npm test` + live testnet script).
- [ ] **Run Records**: Deployed ME Testnet contract addresses, transaction hashes (grant registration, `VetoVault` allow & revert, remote revocation, optional incident proof), and ME Explorer links.
