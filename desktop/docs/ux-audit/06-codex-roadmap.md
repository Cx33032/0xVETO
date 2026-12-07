# 06: Codex implementation roadmap

Each task can be handed to Codex on its own. Specs referenced as `01 §x` live in [01-user-flow.md](01-user-flow.md). Issue IDs are in [05-issue-inventory.md](05-issue-inventory.md).

## Ground rules for every task

1. **Do not edit `src/components/liquid-glass/**`.** Those files are marked "COPY VERBATIM". Override their look from an **unlayered** stylesheet (for example `src/overrides.css`, imported last in `main.tsx`). Unlayered rules beat Tailwind's layered utilities.
2. **Do not weaken Rust validation** (`session.rs` range, decimal and NaN checks) or the atomic-write path.
3. **CSP:** if a change adds runtime-injected `<style>`, update the SHA-256 list in `src-tauri/tauri.conf.json` (see `desktop/README.md`). Prefer static CSS files, which need no hash.
4. **Keep the webview network-free.** Engine calls (track B) go through Rust `#[tauri::command]`s. Do not add `http://127.0.0.1:8787` to `connect-src`.
5. Every motion change must have a `prefers-reduced-motion: reduce` path (≤120 ms opacity, or none).
6. Before marking any task done: `npx tsc --noEmit`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml --locked`.

## Phases and dependencies

```mermaid
flowchart LR
    subgraph P0["Phase 1 · P0 (track A)"]
        CX01[CX-01 Derived status]:::p0
        CX02[CX-02 Load error recovery]:::p0
        CX08[CX-08 Window lifecycle + menu]:::p0
        CX17[CX-17 English README]:::p0
    end
    subgraph P1["Phase 2 · P1 (track A)"]
        CX03[CX-03 Boot without gate]:::p1
        CX04[CX-04 Setup + Protection card]:::p1
        CX05[CX-05 Toolbar status pill]:::p1
        CX06[CX-06 Amount entry + Edit sheet]:::p1
        CX07[CX-07 Account popover]:::p1
        CX09[CX-09 Persisted activity, hide Mandates]:::p1
    end
    subgraph TB["Phase 3 · track B"]
        CX10[CX-10 Engine bridge]:::p0
        CX11[CX-11 Agent-aware status]:::p0
        CX12[CX-12 Agents tab + ME detail]:::p1
        CX13[CX-13 Authorisation sheet]:::p0
    end
    subgraph P2["Phase 4 · P2/P3"]
        CX14[CX-14 Native type + layout]:::p2
        CX15[CX-15 Focus, cursor, colour]:::p2
        CX16[CX-16 Motion system]:::p2
        CX18[CX-18 Bundle split]:::p3
    end
    CX01 --> CX03 --> CX04
    CX01 --> CX05
    CX02 --> CX03
    CX06 --> CX04
    CX05 --> CX11
    CX10 --> CX11 --> CX13
    CX10 --> CX12
    CX14 --> CX05
    CX16 --> CX07
    classDef p0 fill:#3a1414,stroke:#fa4c36,color:#fff
    classDef p1 fill:#2e2416,stroke:#e8a65a,color:#fff
    classDef p2 fill:#232023,stroke:#b8b2af,color:#fff
    classDef p3 fill:#161516,stroke:#5a5456,color:#ddd
```

CX-14 (type and layout) is listed in phase 4 but **can run in parallel from day one**. It touches only CSS and lowers the cost of every later visual task.

---

## Phase 1: P0

### CX-01 · P0 · Derive protection status; remove false "active" claims
- **Problem:** F-01. "Protection active" is shown with no limits or enforcement, alongside "Setup required".
- **Files:** `src/main.tsx`, `src/LaunchScreen.tsx`, `src/Overview.tsx`, new `src/status.ts`.
- **Changes:**
  1. New `src/status.ts` exporting `type ProtectionStatus = 'not-protected' | 'setup-incomplete' | 'preview-armed'` (track A) and `deriveStatus(budget, perOrderLimit)`. Track B extends the union (01 §4.4).
  2. Overview strip: replace the hard-coded "Protection active" with the status text and the icon for that status (`shield-check` only for `preview-armed`).
  3. LaunchScreen: change `successLabel` to "Limits saved" in the interim (removed entirely in CX-03). Status text: "Standby" → "Not protected".
  4. Add a **Preview** tag (11 px, 600, `#cfc8c3` on `#232023`, radius 6, padding 2 px 6 px) right of the brand mark in every header.
- **Expected:** with no saved budget the app never displays "active" or "Protection active". With a saved budget and no engine it says "Preview armed".
- **Dependencies:** none.
- **Acceptance criteria:**
  - [ ] grep for `Protection active` and `'Active'` in `src/` returns no user-facing string.
  - [ ] Fresh profile (no `preview-budget.txt`): Home shows "Not protected".
  - [ ] After Save: "Preview armed" (or "Setup incomplete" if CX-04 adds the per-order step and it is unset).
  - [ ] The Preview tag is visible on every screen and announced once by VoiceOver as part of the toolbar.

### CX-02 · P0 · Recoverable load errors
- **Problem:** F-02, I-09. A corrupt settings file locks the user out permanently.
- **Files:** `src-tauri/src/session.rs`, `src-tauri/src/main.rs`, `src/main.tsx`, new `src/LoadError.tsx`, permissions TOML for new commands.
- **Changes:**
  1. Rust: return a serialisable error `{ code: 'PARSE_FAILED' | 'READ_FAILED' | 'DIR_UNAVAILABLE', message, path }` instead of a `String`.
  2. New commands: `reset_settings()` renames `preview-budget.txt` to `preview-budget.<unix-ts>.bak`, clears the session and returns `Budget` with defaults. `reveal_settings()` opens the folder in Finder (`tauri-plugin-opener`, reveal only).
  3. Frontend LoadError screen (centred, 440 px column): title "Saved settings couldn't be read", body with the code's sentence and the path in 12 px mono, buttons `Reveal in Finder` (secondary), `Reset settings…` (destructive, opens a confirmation: "This keeps a backup copy and starts setup again."), `Try again` (primary).
  4. Status text on this screen: amber "Couldn't start".
- **Expected:** a corrupt file leads to a clear screen, then Reset, then the first-run flow. A transient read error leads to Try again, which then succeeds.
- **Dependencies:** none.
- **Acceptance criteria:**
  - [ ] New Rust tests: `reset_settings` creates a `.bak` and the next `enable` returns defaults with `saved:false`; the error code mapping is covered for each code.
  - [ ] Writing `"invalid"` into the file and launching shows LoadError with code `PARSE_FAILED`, never the generic "Try again" string.
  - [ ] Reset requires confirmation; Esc in the confirmation cancels.
  - [ ] Existing tests still pass.

### CX-08 · P0 · Window lifecycle, native menu, shortcuts
- **Problem:** F-03, I-03, P3-11.
- **Files:** `src-tauri/src/main.rs`, `src-tauri/Cargo.toml`, `tauri.conf.json` capabilities, new `src/useShortcuts.ts`, `src/AccountScreen.tsx` (remove its global listener once CX-07 lands).
- **Changes:**
  1. `on_window_event`: `CloseRequested` → `prevent_close()` and `window.hide()`. `RunEvent::Reopen` → show and focus.
  2. Menu (`tauri::menu`): App (About 0xVETO, Settings… ⌘, [disabled until a prefs screen exists], Hide ⌘H, Quit ⌘Q), Edit (predefined Undo/Redo/Cut/Copy/Paste/Select All), View (Overview ⌘1, Activity ⌘2), Window (Minimise ⌘M, Close ⌘W).
  3. Quit when status ∈ {preview-armed, protected, …}: the frontend shows a confirmation sheet (01 §5.2) and then calls an `app_exit` command. Otherwise quit immediately.
  4. `useShortcuts` hook at the root. It ignores events when `defaultPrevented`, when a `<dialog open>` exists (except Esc), or when the focus is in a text input (for ⌘1–3 still allowed).
  5. `tauri-plugin-single-instance` (focus the existing window) and `tauri-plugin-window-state` (restore the frame).
- **Expected:** standard Mac behaviour. Copy and paste work in the amount field.
- **Dependencies:** none (the quit-confirm condition uses CX-01 status).
- **Acceptance criteria (on a real Mac):**
  - [ ] ⌘W hides; clicking the Dock icon restores, with the same tab and draft.
  - [ ] ⌘Q while armed shows the confirmation; Cancel keeps running; Quit exits.
  - [ ] ⌘C / ⌘V / ⌘A work in the amount field.
  - [ ] ⌘1/⌘2 switch tabs; the shortcuts do nothing while a sheet is open.
  - [ ] Launching a second copy focuses the first window.

### CX-17 · P0 · English README for the submission
- **Problem:** S-01.
- **Files:** `desktop/README.md` → `desktop/README.zh.md`; new English `desktop/README.md`.
- **Changes:** translate the content faithfully (run, build, data location, preview scope, CSP hash note). Link to the other language at the top.
- **Acceptance criteria:** [ ] The English README has the same sections. [ ] No Chinese text remains in `desktop/README.md`.

---

## Phase 2: P1

### CX-03 · P1 · Boot straight to Home; first-arming ceremony only once
- **Problem:** F-04, I-08.
- **Files:** `src/main.tsx`, `src/LaunchScreen.tsx` (repurposed), `src/style.css`, `src-tauri/src/main.rs` (optional `load_settings` alias of `enable`).
- **Changes:**
  1. Replace the `idle` / `arming` phases with `booting | load-error | first-run | home`. Call `enable_protection` (or a renamed `load_settings`) **on mount** with no click.
  2. Render the app shell (toolbar + skeleton cards in `#171618`, no shimmer) on the first frame. If loading takes more than 300 ms, show a spinner in the status pill.
  3. `saved:false` → First-run Welcome (a centred 440 px column on the existing dot-grid backdrop): one sentence of value, three short lines (what it blocks), the Preview notice, `Set up protection` (GlassActionButton, existing styling) and `Not now` (text button). Persist `firstRunDismissed` in the app data dir.
  4. `saved:true` → Home, 180 ms fade, no stagger, last tab restored.
  5. Move the ripple, ✓ and stagger sequence to the **Arm** button on the last setup step (CX-04). Hold the ✓ for 400 ms (was 850). Stagger 60/110/160 ms × 360 ms.
- **Expected:** a returning user sees the console in ≤ backend latency + 180 ms, with no click.
- **Dependencies:** CX-01, CX-02.
- **Acceptance criteria:**
  - [ ] Returning profile: no Launch screen; Home interactive with no user input.
  - [ ] Fresh profile: Welcome; "Not now" → Home with status "Not protected" and the setup banner; on relaunch Welcome is not shown again.
  - [ ] The ripple ceremony plays only on the first successful arming (tracked by a persisted flag).
  - [ ] Reduced motion: no ripple, ✓ visible for 300 ms, Home appears with no stagger.

### CX-04 · P1 · Setup path and unified Protection card
- **Problem:** F-05, F-06, A-04, P3-04.
- **Files:** `src/Overview.tsx`, new `src/SetupSheet.tsx`, new `src/ProtectionCard.tsx`, `src/BudgetCard.tsx` (becomes the editor inside sheets), `src-tauri/src/session.rs` (per-order limit), `src/session.ts`.
- **Changes:**
  1. **Product decision first:** per-order limit in track A (recommended), or "coming with mandates" copy. If it is added: Rust stores `per_order_hundredths` (range 1.00…budget, with the same validation style). The file format becomes `USDT 210000 50000` and stays backward compatible (a missing third field means unset). Add tests.
  2. Setup sheet with 3 steps (Budget → Per-order limit → Review & arm), as in 01 §4.3: direction-aware 180 ms step transition, a step indicator ("Step 2 of 3", 12 px caption, no progress dots), Back at the left of the footer, Continue/Arm at the right.
  3. Setup banner under the H1 while the status is `not-protected` or `setup-incomplete`. The CTA names the next step.
  4. Protection card replaces the Budget and Settings cards: the budget hero (read-only, 56 px) at the top, then rows for Shared budget · Per-order limit · Approval, each with a text "Edit" button that opens the Edit sheet (CX-06) for that row.
  5. Delete the "Setup required" strip button, the "View settings" button and the settings sheet.
- **Expected:** a user can finish setup, and the UI then confirms it is finished.
- **Dependencies:** CX-03 (Arm ceremony), CX-06 (editor).
- **Acceptance criteria:**
  - [ ] From a fresh profile, completing the 3 steps changes the status to "Preview armed" and removes the banner.
  - [ ] Esc at any step closes the sheet and keeps the drafts for the session; relaunch discards them.
  - [ ] A per-order limit greater than the budget cannot continue (inline error, reserved row).
  - [ ] No two surfaces show the same fact (check against 03 §1 table).

### CX-05 · P1 · Toolbar status pill
- **Problem:** A-03.
- **Files:** `src/Overview.tsx` (appbar), new `src/StatusPill.tsx`, `src/style.css`.
- **Changes:** pill (04 §4 specs) between the tabs and the avatar, on every tab. Clicking it opens a popover with a cause sentence and one action. Remove the "Local demo" label (replaced by the Preview tag and avatar badge). The header glow colour is driven by `data-severity` on `.desktop-home`.
- **Dependencies:** CX-01; ideally CX-14.
- **Acceptance criteria:** [ ] The pill is visible and correct on every tab. [ ] Severity changes crossfade in 160 ms. [ ] The glow is absent unless severity is danger. [ ] VoiceOver reads "Protection status: Not protected, button".

### CX-06 · P1 · Correct amount entry; Edit sheet with Review
- **Problem:** F-09, F-10, I-02, I-06, I-07, I-10.
- **Files:** `src/BudgetCard.tsx` → `src/AmountEditor.tsx`, new `src/EditLimitSheet.tsx`, `src/budget-card.css`, `src/Overview.tsx`.
- **Changes:**
  1. `changeEntry` updates only the local `entry` text; **do not call `onAmountChange`** until Enter or blur with a valid value. The hero shows the entry text when it parses, otherwise the last committed value at 50% opacity.
  2. Reserve the error row (`min-height:18px`, `visibility` toggle) so there is no layout shift.
  3. Inside the Edit sheet: the hero is the input (same typography, visible caret, 1 px underline `--focus` on focus). Remove the separate "Edit amount" field. Keyboard: ↑/↓ ±50, ⇧↑/⇧↓ ±500.
  4. Slider label visually hidden (`sr-only`) but present for screen readers. Slider fill `#e9e1d6`.
  5. NumberFlow: `animated={!dragging}`; roll once on pointerup.
  6. Unit: implement the product decision on A6 (remove MEC, or a per-unit range plus the "Amount is not converted" note under the picker).
  7. Edit sheet step 2 = Review (the same sheet, crossfading content, height animated 200 ms). Save shows "Saved ✓" in the sheet for 400 ms, then closes.
- **Dependencies:** none (consumed by CX-04).
- **Acceptance criteria:**
  - [ ] Typing `9999` never changes the hero, slider or draft to `999`. Blur leaves the error and the last committed value.
  - [ ] Enter with a valid value commits; Esc restores the value from before focus.
  - [ ] The error appears with **0 px** layout movement (measure the `getBoundingClientRect` of the Save button before and after).
  - [ ] Dragging from 500 to 5,000 produces one roll animation, on release.
  - [ ] Unit behaviour matches the documented product decision.

### CX-07 · P1 · Account as a popover
- **Problem:** F-07, P3-10.
- **Files:** `src/AccountScreen.tsx` → `src/AccountPopover.tsx`, `src/account.css`, `src/Overview.tsx`.
- **Changes:** reuse `GlassPopupAnchor`/`GlassPopupSurface` (as `CurrencyPicker` does) or a plain popover. 280 px wide, 6 px padding, 12 px radius, items 36 px. Signed out: three providers and the note. Phone opens as an in-popover second view with a back chevron at the top-left. Signed in: provider mark, "Signed in · Apple (demo)", Sign out. Remove the 620 ms ripple delay. Home stays mounted. Add a small provider badge (12 px) at the avatar's bottom-right.
- **Dependencies:** CX-16 (popover motion tokens), optional.
- **Acceptance criteria:** [ ] Opening Account does not unmount the Home tree (React DevTools, or a draft typed in the amount field survives). [ ] Esc or an outside click closes; focus returns to the avatar. [ ] The sign-in choice applies in under 100 ms after the click.

### CX-09 · P1 · Persisted activity; honest Mandates
- **Problem:** F-08, F-11, P3-03, P3-09.
- **Files:** `src-tauri/src/session.rs` (or new `activity.rs`), `src-tauri/src/main.rs`, `src/Overview.tsx`.
- **Changes:**
  1. Append-only `activity.jsonl` in the app data dir: `{ts, kind:'budget_saved'|'limit_saved'|'settings_reset', from, to, unit}`. Command `list_activity(limit)`. Write it in the same command as the budget save, after the budget write succeeds.
  2. Activity rows read "Budget 2,000 → 2,100 USDT", time in the system locale, grouped Today / Yesterday / date.
  3. Overview shows the last 5 plus "View all ⌘2".
  4. Track A: remove the Mandates tab (tabs become Overview · Activity). If the concept must stay visible: a locked row in the Protection card, "Agent mandate · Requires local signer".
  5. Two-line empty states (04 §4).
- **Dependencies:** none.
- **Acceptance criteria:** [ ] Save, relaunch, and the event is still listed. [ ] A failed save writes no event. [ ] Rust test for append and read ordering. [ ] No "draft" label anywhere for a saved value.

---

## Phase 3: track B (connected console)

### CX-10 · P0 (release) · Engine bridge through Rust
- **Problem:** the desktop does not use `docs/API_CONTRACT.md`.
- **Files:** `src-tauri/src/engine.rs` (new), `src-tauri/Cargo.toml` (`reqwest` with `rustls`, or `ureq`), `src-tauri/src/main.rs`, permissions, `src/engine.ts`.
- **Changes:** commands `engine_health()`, `engine_state()`, `engine_confirm(order_id, agent_id, approved)`, `engine_resume(agent_id)`. Base URL is fixed to `http://127.0.0.1:8787` (loopback only; reject any other host). Timeouts of 2 s. Typed responses mirroring §1–2 of the contract. Poll every 2 s while the window is visible and every 15 s while hidden.
- **Acceptance criteria:** [ ] With the server stopped, the status becomes "Blocked · Engine offline" within 2 s. [ ] With `npm run server`, agents Atlas and Iris appear. [ ] The webview CSP is unchanged (no new `connect-src`).

### CX-11 · P0 (release) · Agent-aware status and banners
- **Files:** `src/status.ts`, `src/StatusPill.tsx`, `src/Overview.tsx`.
- **Changes:** extend `deriveStatus` with `displayStatus` per agent using the severity order of 01 §4.4. Red banner for PAUSED or REVOKED with the cause and "Review incident". Resume flows through a confirmation sheet that quotes the trigger.
- **Dependencies:** CX-05, CX-10.
- **Acceptance criteria:** [ ] Run `POST /api/mcp/outbound` with a positions export: within 2 s the pill shows "Paused · Security event" and a banner appears. [ ] Iris is still shown as Active.

### CX-12 · P1 · Agents tab and ME detail
- **Files:** new `src/AgentsTab.tsx`, `src/AgentSheet.tsx`.
- **Changes:** list (name, status pill, spent/remaining bar, per-order cap). The detail sheet shows the mandate revision, `mandateHash`, `toolsSha256`, ME status, owner ME ID and a link to ME Explorer, under a **"Technical details"** disclosure (L3), in 12 px mono with copy buttons.
- **Dependencies:** CX-10.
- **Acceptance criteria:** [ ] After `POST /api/me/revoke`, the agent shows Revoked and the sheet shows the ME state. [ ] Hashes are copyable with ⌘C.

### CX-13 · P0 (release) · Authorisation sheet, notifications, Dock badge
- **Files:** new `src/AuthorisationSheet.tsx`, `src-tauri` (notification plugin, badge), `src/Overview.tsx`.
- **Changes:** implement 01 §6 exactly. Queue; priority overlay; Decline is the default (↩); Approve once needs ⌘↩ or a click; Esc defers. Notifications only for HELD, PAUSED and REVOKED. Badge = pending count. The order ID is the idempotency key, so a double click does not send two confirms.
- **Dependencies:** CX-10, CX-11.
- **Acceptance criteria:** [ ] Evaluating a 600 USDT order for Atlas (cap 500) shows the sheet within 2 s if focused, or a notification if hidden. [ ] Esc keeps it HELD and the pill still shows "Action needed · 1". [ ] Approve sends exactly one `confirm` request. [ ] If the grant was revoked meanwhile, Approve shows the 403 reason inline and does not close silently.

---

## Phase 4: P2/P3 quality

### CX-14 · P2 · Native type scale and layout
- **Problem:** V-01, V-03, V-04, V-05, V-08, F-14, P3-06.
- **Files:** `src/style.css`, `src/launch.css`, `src/account.css`, `src/budget-card.css`.
- **Changes:** replace every `clamp(…vw…)` with the tokens in 04 §2.2 and §3.2. Toolbar 52 px; header paddings 84/20 px; content max-width 1040 px with 32 px padding; card padding 24 px and radius 14 px; remove card min-heights; single column below 960 px; brand mark 28×26 px. Check the traffic-light alignment on hardware.
- **Acceptance criteria:** [ ] `grep -n "vw" src/*.css` returns nothing, except a deliberate decorative glow. [ ] At 1180×760, Overview has no document scroll. [ ] At 1600 px, the card title computes to 17 px and the body to 13 px. [ ] Traffic lights are vertically centred with the brand mark (±1 px) on a Mac.

### CX-15 · P2 · Focus, cursor, selection, colour semantics
- **Problem:** V-02, V-06, V-07, I-05, P3-05.
- **Files:** new `src/overrides.css` (unlayered, imported last), `src/style.css`, `src/BudgetCard.tsx` / `AmountEditor.tsx`.
- **Changes:**
  ```css
  :root{--focus:#f0b9a8;--ok:#8fc9a3;--warn:#e8a65a;--danger:#ff8a77}
  [data-glass-host]:focus-visible,[role=radio]:focus-visible{--tw-ring-color:var(--focus);--tw-ring-offset-color:#080708}
  .currency-trigger:focus-visible,.activity-scroll:focus-visible{outline-color:var(--focus)}
  [data-glass-host],[role=radio],.currency-trigger,.environment label{cursor:default}
  body{user-select:none} .selectable,input,textarea{user-select:text}
  ```
  Slider colour `#e9e1d6`. Token icon 24 px everywhere. Currency popover: raise frost or tint when it overlaps the slider (check on a Mac).
- **Acceptance criteria:** [ ] Every focus ring is `#f0b9a8` with a dark offset. [ ] No `#3291FF` is visible anywhere. [ ] Vermilion appears only in the brand mark and danger states.

### CX-16 · P2 · Motion system
- **Problem:** I-01, I-04, I-11, P3-01, P3-02, P3-08.
- **Files:** `src/style.css`, `src/budget-confirmation.css`, `src/Overview.tsx`, `src/icons/Icon.tsx`.
- **Changes:** add the motion tokens (02 §3.3). Every sheet animates 220 ms in and 140 ms out (`@starting-style` with a `data-closing` fallback). Tabs stay mounted (`hidden` attribute) with a 90/180 ms crossfade. `autoFocus` on the safe default button. Replace the particles with the inline "Saved ✓" swap. Icon glyph motion runs on state change, not on hover. Announce tab changes through a polite live region.
- **Acceptance criteria:** [ ] The settings/edit sheet has visible enter and exit transitions (record at 60 fps). [ ] A draft typed on Overview survives a tab round-trip. [ ] Enter in the Edit sheet triggers Save. [ ] Reduced motion: all of the above become ≤120 ms opacity.

### CX-18 · P3 · Bundle split
- **Problem:** P3-07.
- **Files:** `vite.config.ts`, lazy imports in `src/main.tsx` / `src/Overview.tsx`.
- **Changes:** measure cold start on a Mac first. If time to first paint is over 300 ms, `React.lazy` the AccountPopover, the sweep and the Setup sheet, and use `manualChunks` for `@number-flow` and the glass runtime.
- **Acceptance criteria:** [ ] Initial chunk under 400 kB minified. [ ] No CSP regression (styles still hashed).

---

## Suggested sequencing for the HARBOR deadline (2026-12-21)

| Days | Tasks | Outcome |
|---|---|---|
| 1–2 | CX-01, CX-02, CX-17, CX-14 (in parallel) | No false claims, no lockout, English docs, native layout |
| 3–5 | CX-03, CX-06, CX-04, CX-05 | Coherent first run and returning flow; finishable setup; global status |
| 6–9 | CX-10, CX-11, CX-13 | Demo-video steps 3–5 can be recorded on the desktop console |
| 10–11 | CX-08, CX-07, CX-09, CX-12 | Mac conventions; ME details visible (ME Application criterion) |
| 12+ | CX-15, CX-16, CX-18 | Polish |
