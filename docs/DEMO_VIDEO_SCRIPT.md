# 0xVETO — HARBOR Demo Video Script & Storyboard (3:45 English)

- **Competition**: Meta Earth Hackathon 2026: HARBOR — Track 04 (*AI & Trust Infrastructure*)
- **Target Duration**: **3 minutes 45 seconds** (within the official 3–5 minute rule)
- **Language**: 100% English narration & English subtitles (ensure all recorded desktop UI labels are switched to English before capture)
- **Visual Assets**:
  - **Concept Motion Clips**: Open `docs/demo-motion.html` (or `http://127.0.0.1:8787/motion`) fullscreen at `1920×1080`, press **`H`** to hide the HUD, and step through Scenes 1–5 with `Space` (or `A` for auto-play).
  - **Live Product Captures**:
    1. Chris's macOS Desktop App (`desktop/`) connected to `:8787` (with English labels),
    2. Live Web Operator Console (`http://127.0.0.1:8787/`),
    3. Mobile VETO Kill Switch (`http://127.0.0.1:8787/mobile`) on phone or mobile frame,
    4. Meta Earth Testnet Explorer (`https://www.explorer-testnet.me/`) showing verified Chain 400 contracts and live E2E transactions.

---

## 1. Shot-by-Shot Storyboard & Voiceover Script

| Time | Segment | Visual Source | Exact On-Screen Action | Spoken English Narration |
| :--- | :--- | :--- | :--- | :--- |
| **0:00–0:25** | **Hook: The 1-Second Attack** | `demo-motion.html` **Scene 1** | Obsidian title card fades in: *"Your agent trades. You hold the veto."* Contrast counter flashes: `SHA-256: 2²⁵⁶ ops` vs. `Tricking an AI Agent: 1 prompt`. | *"Everyone panics about whether AI will one day crack SHA-256. In reality, attackers don't need to break cryptography when traders hand raw exchange API keys directly to AI agents. Cracking a private key is hard. Slipping one malicious line into a market feed—or silently editing an MCP tool description—takes one second."* |
| **0:25–0:50** | **Philosophy & Architecture** | `demo-motion.html` **Scene 2** | Dual-boundary 5-node signal pipeline animates: `[AI Agent] → [B1: MCP Info Guard] → [B2: Policy & Signer] → [ME Chain 400] → [OKX / VetoVault]`. Red attack wave bounces off `B1`. | *"Back in 2010, Satoshi didn't assume cryptography could never fail—he designed a two-handed failsafe to contain the blast radius. 0xVETO brings that exact discipline to personal trading agents. Keep using your existing trading agent, while we place two deterministic boundaries between the model and your money: an isolated local firewall on your machine, and an irrevocable kill switch anchored on Meta Earth Chain 400."* |
| **0:50–1:20** | **Act I: Mandate, Key & Normal Trade** | `demo-motion.html` **Scene 3** (8s) → **Chris's macOS Desktop App + Live Console** | Show swivel USB-C key concept (`Key Docked` vs. `Key Pulled`), then cut to real macOS Desktop App / Console showing `Atlas` (`500 USDT` cap, `2,000 USDT` budget, `ME-400` anchored). Run `01 Compliant buy (200 USDT)`. Green signal flows across all 5 nodes to `OKX FILLED`. | *"Every agent gets its own versioned mandate—a per-order cap, a shared budget, and a TAP-15 cryptographic hash pinning its exact MCP tool definitions—anchored on Meta Earth's VetoMandateRegistry. With the physical key docked, Atlas buys 200 USDT of BTC/USDT smoothly. The order clears both boundaries, checks the live grant on Meta Earth, and executes through the isolated signer—the agent never touches OKX secrets."* |
| **1:20–1:50** | **Act I (Cont.): Over-Cap Single-Use Exception** | **Live Console / macOS Desktop App** | Trigger `02 Over-cap buy (600 USDT)`. Amber signal halts at `B2: Policy & Signer`. Humanized approval slip pops up (`+100 USDT over cap · bound to rev 1`). Click `Approve once`. Budget updates to `1,200 USDT`; show cap stays `500 USDT`. | *"Now Atlas tries to buy 600 USDT—100 over its 500-dollar cap. The local signer holds the order and hands you a plain-English approval slip. You can approve this single order once without widening the saved cap, and if you pull the key at any time, every future order drops immediately to per-order review."* |
| **1:50–2:30** | **Act II: Live Prompt Injection, TAP-15 Rug Pull & Exfil Defense** | **Live Console (`http://127.0.0.1:8787/`)** | Click `03 Forged limit (rev=2)`, `04 Tool rug pull (TAP-15 hidden U+200D)`, and `05 Leak positions`. Show red barrier flashing at `B1` & `B2`, `PAUSED // CONTAINED` mechanical stamp slamming onto Atlas, and hashed proof digests appearing in `Blocked incidents`. | *"What happens when the agent is attacked? First, a poisoned market feed claims the limit was raised to 700 and submits a forged revision-2 order. Boundary 1 isolates the prompt, Boundary 2 rejects the revision against Meta Earth, and Atlas pauses automatically. Next, a silent MCP tool rug-pull injects hidden Unicode instructions—caught immediately by our TAP-15 hash pin. Finally, an outbound call tries to exfiltrate open positions to an attacker webhook—blocked at Boundary 1, with only a privacy-preserving SHA-256 digest logged for audit."* |
| **2:30–3:15** | **Act III: Second-Device Mobile VETO & Blast Radius = 1** | `demo-motion.html` **Scene 4** (5s) → **Phone `/mobile` + Console + ME Explorer** | On phone (`/mobile`), lift the striped safety guard, slide **`SLIDE TO VETO ATLAS >>>`**, and sign `revokeGrant(bytes32)` on ME Testnet. Thermal receipt prints with tx hash. Switch back to Console: `Atlas` stamped `REVOKED`. Trigger `01 Compliant buy` (`403 GRANT_REVOKED`) + `07 Vault spend` (`REVERT: Grant revoked`) + `08 Peer survives` (`Iris 600 USDT FILLED`). | *"Even if you're away from your desk, you still hold the veto. On a second device, lift the safety guard, slide to VETO, and sign a single `revokeGrant` transaction on Meta Earth Chain 400. Instantly, two independent enforcement layers lock down Atlas: the local executor blocks even a compliant 200-dollar OKX order with `GRANT_REVOKED`, and our on-chain `VetoVault` contract deterministically reverts any spend under that grant. Meanwhile, peer agent Iris—on its own grant—keeps trading untouched. Blast radius: one agent."* |
| **3:15–3:45** | **On-Chain Proof, Benchmark & Closing** | **ME Explorer** (10s) → `demo-motion.html` **Scene 5** | Briefly show verified `VetoMandateRegistry` (`0xC6d2…8295`) and `VetoVault` (`0x7ca5…a26b`) on `explorer-testnet.me`, then end on Scene 5 metrics slate (`5/5` benign passed, `11/11` attacks blocked, `0` unauthorized fills, `0.12 ms` local gate) and 0xVETO logo. | *"Both smart contracts are live and verified on Meta Earth Testnet Chain 400, alongside an automated utility-versus-security benchmark: 5 out of 5 benign workflows pass, 11 out of 11 adversarial attacks are blocked, zero unauthorized orders reach the venue, and local policy checks finish in under one millisecond. Autonomy shouldn't mean surrendering control. 0xVETO—your agent trades. You hold the veto."* |

---

## 2. Ready-to-Import English Subtitles (`demo-subtitles.srt`)

```srt
1
00:00:00,500 --> 00:00:08,000
Everyone panics about whether AI will one day crack SHA-256.
In reality, attackers don't need to break cryptography when traders hand raw API keys directly to AI agents.

2
00:00:08,200 --> 00:00:15,500
Cracking a private key is hard. Slipping one malicious line into a market feed—or silently editing an MCP tool—takes one second.

3
00:00:16,000 --> 00:00:24,500
Back in 2010, Satoshi designed a two-handed failsafe to contain failures before they happen.
0xVETO brings that exact discipline to personal trading agents.

4
00:00:25,000 --> 00:00:35,000
Keep using your existing trading agent, while we place two deterministic boundaries between the model and your capital:
an isolated local firewall on your machine, and an irrevocable kill switch on Meta Earth Chain 400.

5
00:00:50,000 --> 00:01:02,000
Every agent receives its own versioned mandate—per-order cap, shared budget, and a TAP-15 hash pinning its exact MCP tools—anchored on VetoMandateRegistry.

6
00:01:02,500 --> 00:01:16,000
With the physical key docked, Atlas buys 200 USDT of BTC/USDT smoothly.
It clears both boundaries, checks the live Meta Earth grant, and executes without ever touching OKX secrets.

7
00:01:20,000 --> 00:01:34,000
When Atlas requests 600 USDT—100 over its cap—the local signer holds it and surfaces a plain-English approval slip.
Approve once without widening the cap, or pull the key to require per-order review.

8
00:01:50,000 --> 00:02:06,000
Under attack, a poisoned feed claims a 700-dollar cap and submits a forged revision-2 order.
Boundary 1 isolates the prompt, Boundary 2 rejects the revision against Meta Earth, and Atlas pauses immediately.

9
00:02:06,500 --> 00:02:26,000
A silent TAP-15 MCP tool rug-pull with hidden Unicode is caught by the pinned hash,
and an attempt to exfiltrate open positions is blocked at Boundary 1 with a privacy-preserving SHA-256 audit digest.

10
00:02:30,000 --> 00:02:47,000
Away from your desk, you still hold the veto. On a second device, lift the safety guard,
slide to VETO, and sign a single revokeGrant transaction on Meta Earth Chain 400.

11
00:02:47,500 --> 00:03:03,000
Both enforcement layers lock down Atlas instantly: the local executor blocks even a compliant 200-dollar OKX order,
and VetoVault reverts any on-chain spend under that grant.

12
00:03:03,500 --> 00:03:14,000
Meanwhile, peer agent Iris—operating on its own grant—keeps trading uninterrupted.
Blast radius: one agent.

13
00:03:15,000 --> 00:03:33,000
Both contracts are live and verified on Meta Earth Testnet Chain 400.
In our benchmark: 5 of 5 benign controls pass, 11 of 11 attacks are blocked, zero unauthorized submissions, under 1 ms local latency.

14
00:03:33,500 --> 00:03:44,000
Autonomy shouldn't mean surrendering control.
0xVETO — Your agent trades. You hold the veto.
```

---

## 3. Recording Checklist for Harry & Chris

- [ ] Switch Chris's macOS desktop status labels (`可模拟演示` / `模拟模式`) to English before capturing macOS clips.
- [ ] Record `docs/demo-motion.html` at `1920×1080` (`60 fps`), press `H` to hide bottom controls, and step with `Space`.
- [ ] Use the **same `grantId`** across phone revocation, desktop console block, and `VetoVault` revert so judges see one transaction enforce across both boundaries.
- [ ] Export final MP4 (`1080p`, English audio + burned-in or `.srt` English subtitles, `3:30–4:30`).
