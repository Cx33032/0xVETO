# 05: Issue inventory and prioritisation

**Priority:** P0 critical (interaction, security or functional) · P1 major usability or flow · P2 visual consistency and interaction quality · P3 polish
**Evidence:** [Code] read in source · [Run] seen in the running frontend · [Inferred] not observed on a Mac
**Paths** are relative to `desktop/`. Each issue maps to a Codex task (`CX-nn`) in [06-codex-roadmap.md](06-codex-roadmap.md).

## Summary

| Priority | Count | Theme |
|---|---:|---|
| P0 | 5 | Untrue status, lockout, silent stop on close, authorisation absent, submission language |
| P1 | 14 | Forced re-arm, setup loop, duplicated surfaces, account route, amount commit, unit semantics, persistence, lifecycle, global status, overflow |
| P2 | 17 | Type system, focus, toolbar, motion asymmetry, tab unmount, cursor and selection, refraction, empty space, colour semantics |
| P3 | 11 | Particles, hover glyphs, locale, copy, assets, bundle size |

---

## P0: critical

| ID | Area | Evidence | Location | Issue | Impact | Fix | Task |
|---|---|---|---|---|---|---|---|
| **F-01** | Flow / trust | Code, Run | `src/LaunchScreen.tsx:29,39`; `src/Overview.tsx:145-149`; `src/main.tsx:41-43` | "Enable protection" leads to "Active" and "Protection active", although no mandate, limit or enforcement exists. The same strip says "Setup required". | A security product states something false at its most important point. Users close the app believing they are covered. | Derived status model (01 §4.4). Preview tag. Never "active" without enforcement. | CX-01 |
| **F-02** | Flow / robustness | Code | `src-tauri/src/session.rs:78-81`; `src/main.tsx:44-50` | A malformed `preview-budget.txt` makes `enable` fail with `InvalidData` on every attempt. The UI shows a generic "Try again" and the backend message is dropped. | Permanent lockout with no explanation and no recovery in the UI. | Typed error codes. LoadError screen with Reset… (rename to `.bak`), Reveal in Finder, Try again. | CX-02 |
| **F-03** | Flow / lifecycle | Inferred (Code) | `src-tauri/src/main.rs:29-35` | No `CloseRequested` or `ExitRequested` handling. Closing the window exits the process, and the in-memory session ends silently. | Combined with F-01, the user believes protection continues after closing. | ⌘W hides the window; ⌘Q asks for confirmation when armed; Dock reopen. | CX-08 |
| **F-12** | IA / flow | Code | `src/Overview.tsx` (absent); `docs/API_CONTRACT.md` §1–2 | No representation of HELD orders, PAUSED, REVOKED or BLOCKED, and no authorisation sheet, although the API defines them. | The product's core value (veto) is invisible. Release and demo blocker. | Authorisation sheet, banners, notifications, Dock badge (01 §6). | CX-10…CX-13 |
| **S-01** | Submission | Code | `desktop/README.md` | The README is in Chinese. The HARBOR checklist requires all submission materials in English. | Eligibility risk. | Add an English README (keep the Chinese one as `README.zh.md`). | CX-17 |

---

## P1: major usability and flow

| ID | Area | Evidence | Location | Issue | Fix | Task |
|---|---|---|---|---|---|---|
| **F-04** | Flow | Code, Run | `src/main.tsx:10-35,58-67` | Every launch, returning users included, shows the Launch gate. One click plus ~1.8 s wait. "Standby" implies protection was off. | Boot without a gate. Ceremony only on first arming. Restore the last tab. | CX-03 |
| **F-05** | Flow | Code, Run | `src/Overview.tsx:147-148,194-206` | "Setup required" opens a read-only sheet whose only action loops back. It stays visible after setup. | Setup banner and steps that resolve. The button names the next step. | CX-04 |
| **F-06** | IA | Code, Run | `src/Overview.tsx:147,164,194-206` | Three entry points (strip, card button, sheet) lead to the same read-only facts. | One Protection card with row-level Edit. Remove "View settings". | CX-04 |
| **F-07** | Flow | Code, Run | `src/Overview.tsx:120-125`; `src/AccountScreen.tsx:95-104` | Account replaces the whole window. Back is top-right. A 620 ms wait on leave. Home state is unmounted. | Account popover anchored to the avatar. | CX-07 |
| **F-08** | Flow | Code, Run | `src/Overview.tsx:79-83,175-180` | Mandates "Edit budget" jumps to another tab. The row is labelled "draft" even when saved. | Hide Mandates in track A; mandate detail in track B. | CX-09 |
| **F-09** | Interaction | Code, Run | `src/BudgetCard.tsx:86-91` | Each keystroke commits in-range intermediate values (`9999` shows and stores `999`). Unmount drops the entry text but keeps the polluted draft. | Commit on Enter or blur only; Esc reverts. | CX-06 |
| **F-10** | Product logic | Code | `src/BudgetCard.tsx:21-25`; `session.rs` | Switching USDT → MEC relabels the amount without converting it, using the same 500–5,000 range. | Product decision (A6). Either stables only, or a per-unit range plus a "not converted" note. | CX-06 |
| **F-11** | IA / trust | Code, Run | `src/Overview.tsx:31,97,108-118` | Activity is in memory only. Returning users see "No activity yet" next to a saved budget. | Persisted append-only log. | CX-09 |
| **F-14** | Layout | Run | `src/style.css:19,32,37,47` | Overview is 857 px tall in the default 760 px window. Activity is cut off. | Native scale and 52 px toolbar (04 §3). | CX-14 |
| **I-03** | macOS | Inferred (Code) | `src-tauri/src/main.rs` | No native menu (Edit → Copy/Paste may be missing in inputs), no ⌘W, ⌘Q, ⌘, or ⌘1–3. | Native menu and shortcut hook. | CX-08 |
| **A-03** | IA | Code, Run | `src/Overview.tsx:129-149` | Protection status appears only on the Overview tab. The toolbar spends its space on "Local demo". | Toolbar status pill on every tab. | CX-05 |
| **A-04** | IA | Code, Run | `src/Overview.tsx:161-162` | "Per-order limit: Not set" with no way to set it. | Add an Edit path, or relabel as coming with mandates. | CX-04 |
| **I-09** | Feedback | Run | `src/LaunchScreen.tsx:29`; `src/main.tsx:47` | On failure the status stays grey "Standby" and the message is generic. | Amber status plus a cause-specific message (part of LoadError). | CX-02 |
| **S-02** | Submission | Code | — | The desktop app shows no ME data (grant revision, hash, revoke state, explorer link). The ME Application criterion is weighted 25. | Agent detail with ME fields (track B). | CX-12 |

---

## P2: visual consistency and interaction quality

| ID | Area | Evidence | Location | Issue | Fix | Task |
|---|---|---|---|---|---|---|
| **V-01** | Type | Code, Run | `src/style.css:19-27,32-48`; `src/budget-card.css:9` | `vw`-fluid type and spacing: 31 px card titles and 20 px rows at 1600 px beside fixed 13 px controls. | Fixed native scale (04 §2.2). | CX-14 |
| **V-02** | Focus | Code | `glass-button.tsx:82`; `glass-action-button.tsx:309`; `glass-tabs.tsx:73`; `budget-card.css:21`; `style.css:12` | Three focus colours (`#3291FF`, `#dc9180`, `#eac5b7`) and a white ring offset. | One `--focus` token through an unlayered override. Do not edit the vendored kit. | CX-15 |
| **V-03** | Toolbar | Code, Inferred | `src/style.css:19`; `src/launch.css:9-15`; `src/account.css:23-30` | Toolbar 74–100 px tall. Traffic lights probably off-centre. 51 px right-edge misalignment with content. | 52 px toolbar, aligned to the window edges. | CX-14 |
| **V-04** | Hierarchy | Code, Run | `src/style.css:25,34` | H1:H2 ratio is 1.39×; card titles too loud. | 26 / 17 px. | CX-14 |
| **V-05** | Layout | Run | `src/style.css:37,47` | Forced min-heights leave ~160 px empty in Settings and 200 px for an empty Activity card. | Content-driven heights. | CX-14 |
| **V-06** | Colour | Code, Run | `src/BudgetCard.tsx:169`; `src/style.css:18` | Vermilion used for a neutral slider and an always-on header glow. | Cream slider; glow follows status severity. | CX-15 |
| **V-07** | Glass | Run | `src/BudgetCard.tsx:48-66` | The currency popover refracts the red slider through its first row [evidence/08]. | Higher frost or tint over high-chroma content; check on a Mac. | CX-15 |
| **I-01** | Motion | Code | `src/budget-confirmation.css:10`; `src/Overview.tsx:68` | Review sheet animates in, Settings sheet does not, and both close instantly. | 220 ms in / 140 ms out for every sheet. | CX-16 |
| **I-02** | Layout shift | Run | `src/BudgetCard.tsx:156` | The error row inserts 21 px and pushes the grid. | Reserved 18 px row. | CX-06 |
| **I-04** | Tabs | Code | `src/Overview.tsx:144-180` | Tab switch is a hard cut and unmounts content (entry text, scroll lost). | Keep tabs mounted (`hidden`) and crossfade 90/180 ms. | CX-16 |
| **I-05** | macOS | Code | glass kit, `src/style.css:23`, `src/BudgetCard.tsx:54` | `cursor:pointer` on buttons; chrome text selectable. | `cursor:default`; `user-select:none` on chrome. | CX-15 |
| **I-06** | Redundancy | Code, Run | `src/BudgetCard.tsx:168` | Visible "Budget in USDT" slider label duplicates the card title. | Hide the label visually, keep it for screen readers. | CX-06 |
| **I-07** | Redundancy | Code, Run | `src/BudgetCard.tsx:107-155` | Two editors for one value (hero label plus "Edit amount" field). | Hero becomes the input inside the Edit sheet. | CX-06 |
| **I-08** | Launch timing | Code | `src/main.tsx:22-26`; `src/style.css:16,71-76` | ~1.8–2.2 s from click to settled Home. | ≤1.5 s, once per install; returning users 180 ms. | CX-03 |
| **I-10** | Slider feedback | Code | `src/BudgetCard.tsx:115-116` | The NumberFlow roll restarts on every 50-step tick while dragging. | Disable the roll during a drag; roll once on release. | CX-06 |
| **I-11** | Dialogs | Code | `src/Overview.tsx:189-205` | `showModal()` focuses the first button (Cancel), so Enter does not activate the primary action. | `autoFocus` on the safe default (Save / Close; Decline for authorisation). | CX-16 |
| **V-08** | Dead code | Code | `src/style.css:64` | The `max-width:760px` breakpoint never applies (window minWidth is 820). | Replace with a 960 px single-column breakpoint. | CX-14 |

---

## P3: polish

| ID | Area | Evidence | Location | Issue | Fix | Task |
|---|---|---|---|---|---|---|
| P3-01 | Tone | Code | `src/budget-confirmation.css:15-50`; `src/Overview.tsx:154-156` | Banknote particles after a save feel celebratory. | Inline "Saved ✓" swap. Keep particles for the first arming only, if at all. | CX-16 |
| P3-02 | Motion | Code | `src/icons/Icon.tsx:39-40` | Glyph animation on every card hover. | Play on state change only. | CX-16 |
| P3-03 | Locale | Code | `src/Overview.tsx:13` | Forced `en-GB` 24-hour clock. | System locale. | CX-09 |
| P3-04 | Copy | Code | `src/Overview.tsx:143,187`; `src/AccountScreen.tsx:129` | "Security overview" is generic. "for the local demo" repeated in action copy. | Naming table (03 §6). | CX-04 |
| P3-05 | Assets | Code | `src/budget-card.css:24` | Token icon 24 px in the trigger vs 27 px in the menu. | One size. | CX-15 |
| P3-06 | Brand mark | Code | `src/style.css:20` | 38×36 px mark is large for a native toolbar. | 28×26 px. | CX-14 |
| P3-07 | Performance | Run (build) | `vite build` | Single 712 kB JS chunk (249 kB gzip). | Lazy-load AccountScreen, the sweep, and WebGL modules not needed on first paint. Measure cold start on a Mac first. | CX-18 |
| P3-08 | A11y | Code | `src/style.css:26` | `h1:focus{outline:0}`: keyboard users get no cue after tab change. | Live-region announcement or visible focus on the tab. | CX-16 |
| P3-09 | Empty states | Run | `src/Overview.tsx:109,177` | One-line empty states with no meaning or next step. | Two-line pattern (04 §4). | CX-09 |
| P3-10 | Identity copy | Run | `src/Overview.tsx:134` | "Apple demo" next to the avatar reads like a device. | Avatar badge plus "Signed in · Apple (demo)" in the popover. | CX-07 |
| P3-11 | Shortcuts | Code | `src/AccountScreen.tsx:85-93` | A global `window` keydown listener per screen will collide with future shortcuts. | Central `useShortcuts`. | CX-08 |

---

## Not issues (checked and fine)

- Guards against repeated clicks on Enable, Save and Account actions. [Code]
- Esc is ignored while a save is in progress. [Code `Overview.tsx:183`]
- Rust validation rejects NaN, ∞, out-of-range values and more than two decimals, and writes atomically through a temp file and rename. [Code + unit tests]
- Text contrast meets WCAG AA or better throughout. [computed, 04 §5.1]
- Reduced motion is honoured, including live preference changes. [Code]
- CSP is strict: `script-src 'self'`, hashed styles, no remote origins. [Code `tauri.conf.json`]
