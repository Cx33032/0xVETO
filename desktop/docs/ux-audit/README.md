# 0xVETO Desktop v0.1.8: UI/UX and Interaction Audit

**Scope:** `desktop/` (Tauri 2 + React 19 + Rust), commit `97ff15f`, version 0.1.8
**Audit date:** 2026-12-07
**Type:** audit and architecture review only. No product source code was changed.

| # | Document | What it covers |
|---|---|---|
| 0 | **This file** | Method, overall assessment, scores, HARBOR rating |
| 1 | [01-user-flow.md](01-user-flow.md) | **Highest priority.** Current vs. proposed flow, state machines, transition tables, per-interaction breakdown |
| 2 | [02-interaction.md](02-interaction.md) | States, motion, feedback, keyboard, macOS conventions |
| 3 | [03-information-architecture.md](03-information-architecture.md) | Structure, status visibility, progressive disclosure |
| 4 | [04-visual-design.md](04-visual-design.md) | Type, spacing, colour, components, responsiveness, with exact values |
| 5 | [05-issue-inventory.md](05-issue-inventory.md) | Every finding with file:line, ranked P0–P3 |
| 6 | [06-codex-roadmap.md](06-codex-roadmap.md) | Task list ready to hand to Codex, with acceptance criteria |
| — | [evidence/](evidence/) | Screenshots of the running UI used as evidence |

---

## 1. Method and how much was verified

Every finding is tagged by how it was established:

| Tag | Meaning |
|---|---|
| **[Code]** | Read in source. File and line are given. |
| **[Run]** | Seen in the running frontend (see below). |
| **[Inferred]** | Expected from the code and platform behaviour, but **not observed** on a real Mac. Check it on hardware before acting. |

**What was run:** the Vite frontend (`npm ci`, `vite`) in headless Chromium 1180×760, 1600×1000 and 820×560 (the minimum window), with WebGL through SwiftShader. A small script stood in for the Tauri IPC (`window.__TAURI_INTERNALS__.invoke`) and copied the contract of `enable_protection` and `save_budget` in `src-tauri/src/main.rs`. It ran five scenarios: first run, returning user (`MEC 3250` saved), a failed start, a slow start (2.5 s) and a failed save. `tsc --noEmit` and `vite build` both pass.

**What was not run, and is therefore not claimed:**
- The real macOS WebKit window. Traffic-light placement, vibrancy, native menu, window close and quit, trackpad feel, and the 120 Hz feel of the glass physics were **not observed**.
- Animation smoothness. The screenshots prove that states and layout exist. They do not prove frame pacing. SwiftShader is a software GPU, so nothing here is a statement about performance on the GPU.
- The Rust backend live. Its behaviour comes from `session.rs` and its unit tests.

---

## 2. Overall product assessment

### One-paragraph verdict

v0.1.8 is a **well-crafted visual shell around a flow that tells users something untrue**. Component-level craft is clearly above hackathon level: the glass materials, the dot-grid shock ripple, focus restoration, `prefers-reduced-motion` support, atomic budget writes in Rust, CSP hashes and the guard against repeated clicks. The product logic is where it falls short. The first thing a user does is press **Enable protection**. The app then says **Protection active** while it enforces nothing: no mandate is signed, no per-order limit exists, and no agent is connected. The same strip also says **Setup required**, and that button opens a read-only sheet that cannot complete setup. The real objects of 0xVETO (agents, mandates, held orders, blocks, revocations), which `docs/API_CONTRACT.md` already defines, do not appear anywhere in the desktop app. For security software, an untrue status line is the most damaging bug possible, because trust is the product.

### Readiness

| Dimension | State | Release-ready? |
|---|---|---|
| Visual maturity | Distinctive warm-dark identity with refined glass and motion. Typography system is web-fluid, not native. | Close, after P2 fixes |
| Interaction quality | Good micro-interactions. Input-commit bug, layout shift, no app-lifecycle or keyboard conventions. | No |
| Information architecture | Three tabs, of which two are near-empty. Core domain is missing. Status is not global. | No |
| User flow & navigation | Misleading status, setup dead-end loop, forced re-arm on every launch, unrecoverable load error | **No (blocking)** |
| Honesty / trust | "Protection active" with nothing enforced | **No (P0)** |

### What to keep (do not redesign)

- The **warm graphite and cream palette** with the vermilion `V` mark (`#050505`, `#171618`, `#f6f0e6`, `#fa4c36`). It is ownable and does not look like generic crypto UI.
- The **dot-grid shock ripple** as the "arming" moment. Move it to the point where arming means something (see 01 §4).
- **Liquid-glass controls**, used with more restraint.
- The **Review → Save** pattern for changing limits: an explicit second step before a security limit changes. Extend it; do not remove it.
- The engineering hygiene: `writing` / `starting` refs against repeated clicks, focus return, `inert` during transitions, temp-file atomic saves, tested Rust parsing.

---

## 3. Quantitative evaluation (out of 100)

| Dimension | Score | Main reasons |
|---|---:|---|
| **Visual Design** | **72** | + Coherent, ownable palette; refined glass; good numeral treatment (tabular, tight tracking). − Fluid `vw` type, so 31 px card titles at 1600 px while controls stay 13–14 px; three focus-ring colours; 74–100 px appbar; empty card areas; vermilion used on a neutral control (slider) and on the header glow regardless of state. |
| **Interaction Quality** | **63** | + Focus management, reduced motion, pending/success/error on the launch action, double-submit guards. − Each keystroke commits intermediate amounts (`9999` shows and stores `999`); error row shifts layout; sheets animate in but snap out, and only one of the two animates in; tab switch unmounts state; no ⌘-shortcuts, menu or window-close semantics; web `cursor:pointer`; a ~1.8 s gate on every launch. |
| **Information Architecture** | **41** | − The product's real objects (agents, mandates, held orders, incidents, ME status) are absent; three entry points lead to the same read-only facts; the Mandates tab shows a budget; status lives in one tab instead of the window chrome; "Per-order limit: Not set" with no way to set it; activity is session-only. |
| **User Flow & Navigation Logic** | **36** | − Untrue "Protection active"; "Setup required" loops back to itself; returning users must re-press Enable; corrupt settings cause a permanent lockout with a generic "Try again"; account is a full-screen route with Back on the right; cross-tab jump from Mandates; closing the window silently ends the "active" session; authorisation (HELD/PAUSED/REVOKED) has no flow at all. |
| **Weighted overall** (flow 40 / interaction 25 / IA 20 / visual 15) | **50** | Shell quality is high. Product logic is not yet credible for a security tool. |

**Projected after the roadmap:** P0 → ~62, P0+P1 → ~78, P0–P2 → ~85.

---

## 4. Rating against the HARBOR criteria

> **Source caveat.** The official page (`https://www.mec.me/en-US/hackathon/harbor`) could not be fetched from this sandbox (DNS blocked), and a web search did not return the rubric. The weights below come from the team's own copy in `docs/PRODUCT_HANDBOOK.md` §6 and `docs/HARBOR_SUBMISSION_CHECKLIST.md`. Check them against the official page before relying on the numbers.

The rating covers **the desktop app as a submission artefact**. It is not a rating of the whole repository: the contracts, Node engine and tests were outside this audit.

| HARBOR criterion | Weight | Desktop today | Why | After roadmap P0+P1 |
|---|---:|---:|---|---:|
| Technical Implementation | 30 | **18** | Typed Tauri IPC, atomic writes, Rust unit tests, strict CSP with hashes, reduced-motion paths. But the desktop is an island: it does not call the `:8787` API, so none of the 4-module architecture is visible through it. 712 kB single JS chunk. | 24 |
| ME Application | 25 | **3** | No ME interaction: no `grantRevision`, `mandateHash`, ME status, revoke state or explorer link. MEC appears only as a currency label. This is the biggest gap relative to the rubric. | 17 |
| Product Value | 20 | **8** | The app shows "set a number and save it locally". The veto value (an order held or blocked, the owner deciding) is never shown. | 15 |
| Degree of Innovation | 15 | **7** | The interaction craft (glass, ripple arming) is original. The innovative part, separating the information boundary from the execution boundary, is invisible in the UI. | 11 |
| User Experience | 10 | **5** | Polished surface, but the flow problems above. | 8 |
| **Total** | **100** | **41** | | **75** |

**Submission-specific blockers found during the audit:**
1. `desktop/README.md` is written in Chinese. The checklist says *"All submission materials must be in English."* Translate it (or add an English README alongside it) before submitting. → `CX-17`
2. The demo-video script in the checklist needs a held order, a blocked order and a revocation shown on a desktop console. The desktop has none of these screens. → `CX-10`–`CX-13`

---

## 5. Top 10 actions (in order)

1. **Tell the truth in the status line.** Derive it from real state; never say "active" while nothing is enforced. `CX-01`
2. **Remove the forced "Enable protection" gate for returning users.** Boot straight to Home. Keep the ripple ceremony for the first arming only. `CX-03`
3. **Replace the "Setup required" loop** with a real setup path that ends in a resolved state. `CX-04`
4. **Recover from unreadable settings** with Reset or Reveal in Finder, instead of an endless Retry. `CX-02`
5. **Fix amount entry:** commit only on Enter or blur, never on each keystroke. Reserve space for the error row. `CX-06`
6. **Make the protection status global:** appbar pill and dock badge, the same on every tab. `CX-05`
7. **Account becomes a popover** anchored to the avatar, not a full-screen route. `CX-07`
8. **Window lifecycle:** ⌘W hides the window, ⌘Q confirms when protection is armed, add a native menu and ⌘1–3 / ⌘, shortcuts. `CX-08`
9. **Connect to the documented API** and add the held-order authorisation sheet, the paused and revoked states, and the incident log. `CX-10`–`CX-13`
10. **Native type scale:** fixed sizes instead of `vw` clamps, one focus token, 52 px toolbar. `CX-14`, `CX-15`
