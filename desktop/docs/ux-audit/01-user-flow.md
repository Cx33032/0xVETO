# 01: User flow, page sequencing and navigation logic

> Highest-priority section. Tags: **[Code]** read in source · **[Run]** seen in the running frontend · **[Inferred]** not observed on a Mac.

---

## 1. Product assumptions this flow is built on

The desktop README says USB-key detection, transaction signing and exchange integration are "later development". The repository docs (`docs/PRODUCT_HANDBOOK.md`, `docs/API_CONTRACT.md`) define the target product. To avoid inventing functionality, the proposed flow rests on these explicit assumptions. **Confirm or correct them before implementing.**

| # | Assumption | Source | If wrong |
|---|---|---|---|
| A1 | The desktop app is the owner's console for the **Local Signer & Policy Engine**. It shows and controls agents, mandates, held orders and incidents. | Handbook §2 module 2 ("Isolated local service + desktop web UI"); API_CONTRACT §2 ("Endpoints for Chris (Desktop Console…)") | Drop track B; track A still applies |
| A2 | "Protected" means: a signed mandate exists **and** enforcement is reachable. A saved budget alone is not protection. | Handbook §1 ("Before trading: You sign a clear… Mandate") | Status vocabulary in §5 changes, structure does not |
| A3 | Agent states come from the API enum: `ACTIVE`, `PER_ORDER`, `HELD`, `PAUSED`, `REVOKED`, `BLOCKED`. | API_CONTRACT §1 | Map new states onto the same severity ladder |
| A4 | The policy engine fails closed. If the UI process quits, agents must not gain authority. | Handbook "BLOCKED: ME unreachable (fail-closed)" | Quit confirmation copy changes |
| A5 | Until the API is wired in, the build is a **preview** and must say so. | desktop/README.md | — |
| A6 | Budget denomination: USDT and USDC are interchangeable stable units. MEC is **not** (it has a different value) and should not share the 500–5,000 range without a product decision. | BudgetCard `tokens`, `MIN`/`MAX` | Keep MEC but add a unit-specific range |

The roadmap is split accordingly:
- **Track A** (CX-01…CX-09, CX-14…CX-17) fixes the flow inside today's local-only scope. Nothing new is invented.
- **Track B** (CX-10…CX-13) connects the console to the documented API.

---

## 2. Existing flow (as built in v0.1.8)

### 2.1 Screen flow

```mermaid
flowchart TD
    L([App launch]) --> LI["LaunchScreen · phase=idle<br/>status 'Standby' · 'Enable protection'"]
    LI -- click --> LA["phase=arming<br/>status 'Starting' · spinner"]
    LA -- "invoke ok" --> LAC["phase=active<br/>status 'Active' · ✓ 'Protection active'<br/>≥320 ms (ripple)"]
    LA -- "invoke error" --> LE["phase=idle<br/>'Retry protection' + generic error"]
    LE -- click --> LA
    LAC -- "850 ms" --> LV["phase=leaving<br/>startup layer fades 350 ms<br/>home staggers in 460 ms"]
    LV --> H["Home · Overview tab<br/>'Protection active' + 'Setup required'"]

    H -- "Setup required" --> SS["Settings sheet (read-only)"]
    H -- "View settings" --> SS
    SS -- "Edit budget" --> H
    SS -- "Close / Esc" --> H
    H -- "Review budget" --> RS["Review sheet"]
    RS -- "Save budget ✓" --> H
    RS -- "Save ✗" --> RS
    RS -- "Cancel / Esc" --> H
    H -- "Mandates tab" --> M["Mandates · 'No signed mandates'<br/>'Local budget draft' + 'Edit budget'"]
    M -- "Edit budget" --> H
    H -- "Activity tab" --> AC["Activity · this session only"]
    H -- "avatar" --> ACC["AccountScreen (replaces whole window)"]
    ACC -- "Back / Esc (≈620 ms ripple delay)" --> H
    ACC -- "Google / Apple" --> H
    ACC -- "Phone" --> PH["Phone step"] -- "Use demo number" --> H
    H -- "close window ⌘W / red light" --> Q([Process exits · in-memory session lost])

    classDef bad fill:#3a1414,stroke:#fa4c36,color:#fff;
    class H,SS,LE,Q,ACC bad;
```

Nodes in red contain a P0 or P1 flow defect (§3).

### 2.2 Current app-phase state machine [Code `src/main.tsx:10-56`]

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> arming: click Enable (start())
    arming --> active: enable_protection resolves
    arming --> idle: rejects (error set, starting=null)
    active --> leaving: after max(320, 950 − elapsed) ms
    leaving --> home: after 850 ms
    home --> [*]: window closed (no handler)
```

Notes:
- **Every launch goes through `idle`.** Nothing skips it for a returning user. `Session::enable` already returns `saved: true`, so the frontend has the information it needs to skip it.
- `active → leaving → home` takes **≥1.17 s of forced waiting** after the backend has answered: 320 ms minimum plus 850 ms. Measured from the click, it is ~1.8 s.
- The error path throws away the backend's message (`main.tsx:47-51` replaces it with a constant string).

### 2.3 Current Home overlays [Code `src/Overview.tsx`]

| Overlay | State var | Mount | Notes |
|---|---|---|---|
| Review sheet | `sheet='budget'` | native `<dialog>.showModal()` | Entry animation 200 ms, exit instant (`budget-confirmation.css:10`) |
| Settings sheet | `sheet='settings'` | same `<dialog>` | **No** entry animation, exit instant |
| Account | `accountOpen` | **Replaces** the whole Home tree (`Overview.tsx:120-125`) | Unmounts BudgetCard, losing in-progress entry text and scroll position |
| Currency menu | internal to `Select` | popover | Glass refraction picks up the red slider underneath [Run, evidence/08] |

---

## 3. Problem interactions (full breakdown)

Format: **Current page → User action → Trigger condition → Current behaviour → Expected behaviour → Destination page/state**

### F-01 · P0 · Status claims protection that does not exist
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Launch | Click **Enable protection** | `enable_protection` resolves, whatever its content | Button turns to "✓ Protection active" and the status turns to "Active". Home shows **"Protection active"** next to **"Setup required"** [Run evidence/04]. In reality no mandate exists, the per-order limit is "Not set", and nothing intercepts anything. | The status is **derived** from state (§5). With no saved budget or mandate it reads **"Not protected · Set up"**. A preview build always carries a **Preview** marker. "Active" is used only when enforcement is real (track B), or labelled "Preview armed" in track A. | Home in `NotProtected` state with the setup banner |

Files: `LaunchScreen.tsx:27,37`, `Overview.tsx:145-149`, `main.tsx:41-43`.

### F-02 · P0 · Unreadable settings cause a permanent lockout
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Launch | Click Enable (or Retry) | `preview-budget.txt` exists but fails `parse_saved` (`session.rs:80`) | Rust returns `InvalidData`. The frontend shows the constant "Could not open the local protection session. Try again." Retry hits the same file and fails the same way, **forever**. The user cannot reach the app and is given no reason. | Boot shows a **Load error** screen naming the cause ("Saved settings couldn't be read"), with **Reset settings…** (confirmation dialog; renames the file to `.bak`, then boots as first run), **Reveal in Finder**, and **Try again**. | `LoadError` → `FirstRun` (after reset) or `Booting` (retry) |

### F-03 · P0 · Closing the window silently ends the "active" session
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home (status "Protection active") | Red traffic light, ⌘W or ⌘Q | Any | [Inferred from `main.rs:29-35`, no window or run-event handling] The process exits and the in-memory `Session` is gone. The user was told protection was active; nothing tells them it has stopped. | **⌘W / red light:** hide the window and keep running (macOS convention for background security apps; the app stays in the Dock and can be reopened by clicking it). **⌘Q while armed:** confirmation sheet: "Quit 0xVETO? Local enforcement stops. Agents will be blocked until you reopen 0xVETO." [Quit] [Cancel]. The copy assumes fail-closed (A4). **⌘Q while not armed:** quit immediately. | Hidden (still running) / Quit-confirm sheet / exit |

### F-04 · P1 · Returning users must re-arm on every launch
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Launch | Open app | Saved settings exist (`saved: true`) | Same Launch screen as first run. The user must click and then wait ~1.8 s. "Standby" suggests protection was off, which it was not meant to be. | **No gate.** Boot loads settings in the background, and the app shell (appbar + Home skeleton) renders on the first frame. If the load takes more than 300 ms, the status pill shows "Loading…" with a spinner. Home is ready ≤150 ms after the backend answers, with a 180 ms fade and no stagger. The last tab is restored. | `Home` (restored tab) |

### F-05 · P1 · "Setup required" is a dead-end loop
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home · Overview | Click **Setup required** | Always shown, even after the budget is saved [Run evidence/06] | Opens a **read-only** "Protection settings" sheet. Its only action, "Edit budget", closes the sheet and focuses the slider of a budget that may already be saved. Setup is never completed, so the button never goes away. | The button appears **only while setup is incomplete**, and its label names the next step ("Set budget", "Set per-order limit", "Sign mandate"). Clicking it opens the **Setup sheet** at the first incomplete step. When all steps are complete, the button disappears and the status becomes "Protected" (track B) or "Preview armed" (track A). | Setup sheet (step N) → Home with resolved status |

### F-06 · P1 · Three entry points to the same read-only facts
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home · Overview | **Setup required**, **View settings**, or the Settings panel itself | — | Two buttons open the same sheet, and that sheet repeats the panel's own rows (Execution mode, Per-order limit) plus two more. | **One** place for each fact. The Protection panel shows the checklist and limits inline and allows editing each row (per-row "Edit" opens a popover or sheet for that row). Remove "View settings". **⌘,** opens app Settings (preferences such as launch at login and notifications), which is not protection configuration. | Inline edit on Home |

### F-07 · P1 · Account is a full-screen route with Back on the right
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home | Click avatar | — | Home is **unmounted** and replaced by a full-window Account page with its own dot backdrop [Run evidence/10]. Back sits top-right, which is not the macOS position. Leaving waits ~620 ms for a ripple (`AccountScreen.tsx:62`). In-progress amount text in BudgetCard is lost because the component unmounts. | **Popover** anchored under the avatar: 280 px wide, 12 px radius, opens in 160 ms (`--ease-out`). Signed out: three provider buttons and the "Local demo, no credentials" note. Signed in: identity row and **Sign out**. Phone opens inside the popover as a second step, with a back chevron at the top-left of the popover. Esc or a click outside closes it. Home stays mounted underneath. | Popover over Home |

### F-08 · P1 · Mandates → "Edit budget" jumps tabs without warning
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Mandates tab | Click **Edit budget** | — | The tab switches to Overview and the slider gets focus (`Overview.tsx:79-83`). Context switches with no transition; the user is unsure where they are. The row says "Local budget **draft**" even when the budget is saved. | Track A: the Mandates tab does not show the budget. It shows an honest empty state ("Mandates bind an agent to limits you sign. Available when the local signer is connected.") with no action, or the tab is hidden until track B. Track B: each mandate row opens a **Mandate detail sheet**, and edits create a new revision through Review → Sign. | Stay on Mandates |

### F-09 · P1 · Each keystroke commits intermediate amounts
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home · Budget card | Type `9999` into Edit amount | Each `onChange` (`BudgetCard.tsx:86-91`) | `999` is in range, so `onAmountChange(999)` fires. The hero shows **999**, the slider moves to 999, and the field shows 9999 with an error [Run evidence/09]. If the user then opens Account or switches tab, BudgetCard unmounts, the entry text is dropped, and draft = 999 can be reviewed and saved. | While editing, the hero shows the **typed text** (or the last committed value with a "typing" style), and the slider does not move. **Commit only on Enter or blur when the value is valid.** Esc reverts. When the value is invalid, blur keeps the text and the error and does not commit. | Same card; draft updated only on commit |

### F-10 · P1 · Changing the unit relabels the amount without converting it
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home · Budget card | Pick **MEC** in the currency menu | — | "2,000 USDT" becomes "2,000 MEC" with the same range (500–5,000). | Per A6: either (a) offer only USDT and USDC, or (b) keep MEC with its own range and an inline note "Amount is not converted." Changing the unit always marks the card as draft (already the case) and requires Review. | Same card, draft |

### F-11 · P1 · Activity forgets everything on relaunch
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home / Activity | Relaunch | A budget was saved in an earlier session | "No activity yet", yet the card shows "Saved locally 3,250 MEC" [Run evidence/11]. For a security tool, the activity list is an **audit trail** and must persist. | Persist events (append-only JSONL in the app data dir). Show "Today / Yesterday / date" groups. The Overview card shows the last 5 with "View all" (⌘3). | Activity tab |

### F-12 · P1 · No authorisation, block or revoke flow (release blocker for the stated product)
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Any | — (system-initiated) | An agent order is `HELD`, an agent becomes `PAUSED`, the grant is `REVOKED`, or ME is unreachable (`BLOCKED`) | Not represented anywhere in the desktop app. | See §6 for the full authorisation flow: a system notification and Dock badge, a status pill showing "Action needed", and an **Authorisation sheet** with order details, the rule that triggered it and the revision, offering **Decline** and **Approve once**. Esc means "decide later", never "decline". | Authorisation sheet → Home |

### F-13 · P2 · The launch error carries no cause or next step
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Launch | Click Enable | Rejects | The status stays "Standby" (neutral grey) while the action failed. Generic message. The droplet splits and the label becomes "Retry protection" [Run evidence/03]. | Covered by the Booting/LoadError design: status turns amber "Couldn't start". The message comes from a typed error code (`READ_FAILED`, `PARSE_FAILED`, `DIR_UNAVAILABLE`), each with its own action. | LoadError |

### F-14 · P2 · The home content needs scrolling at the default window size
| Current page | User action | Trigger condition | Current behaviour | Expected behaviour | Destination |
|---|---|---|---|---|---|
| Home | Launch at the default 1180×760 | — | Content is 857 px tall in a 760 px window [Run]. The Activity card is cut off, and at 820×560 the document is 728 px. | With the native type scale (04 §2) and a 52 px toolbar, Overview fits in 760 px. Activity uses the remaining height with internal scroll. | — |

---

## 4. Proposed flow (optimised architecture)

### 4.1 Principles

1. **Status is derived, never declared.** No button "turns protection on". Protection is the result of a complete configuration (and, in track B, a live engine).
2. **No gate for returning users.** The app opens straight to the console.
3. **The ceremony goes where it means something.** The dot-grid ripple and the "✓" mark the moment the user **arms** for the first time (track A: saves their first limits; track B: signs the first mandate). It is not a splash screen.
4. **Overlays by weight:** popover for choosing or identity, sheet for decisions that change security posture, full page never.
5. **Esc never makes a security decision.** It dismisses or defers.
6. **One fact, one place.** Edits happen next to the fact.

### 4.2 Proposed screen flow

```mermaid
flowchart TD
    L([App launch]) --> B{"Boot<br/>(invisible ≤300 ms)"}
    B -- "settings unreadable" --> LE["Load error<br/>Reset… · Reveal in Finder · Try again"]
    LE -- "Try again" --> B
    LE -- "Reset (confirmed)" --> FR
    B -- "no saved settings" --> FR["First run · Welcome<br/>what 0xVETO does · Preview notice"]
    B -- "saved settings" --> H["Home (restored tab)<br/>status derived"]

    FR -- "Set up protection" --> S1["Setup · 1 Budget"]
    FR -- "Not now" --> H
    S1 -- Continue --> S2["Setup · 2 Per-order limit<br/>(≤ budget)"]
    S2 -- Continue --> S3["Setup · 3 Review & arm<br/>(B: sign mandate)"]
    S2 -- Back --> S1
    S3 -- Back --> S2
    S3 -- "Arm ✓ (ripple ceremony, once)" --> H
    S1 & S2 & S3 -- "Esc / Not now" --> H

    H -- "setup banner CTA" --> S1
    H -- "row ‘Edit’" --> ED["Edit sheet for that limit<br/>Review → Save"]
    ED --> H
    H -- avatar --> AP["Account popover"]
    AP --> H
    H -- "⌘1/2/3 or tabs" --> T["Overview · Agents* · Activity"]
    N(["HELD / PAUSED / REVOKED event"]) --> AZ["Authorisation sheet<br/>(highest overlay priority)"]
    AZ -- "Approve once / Decline" --> H
    AZ -- "Esc = decide later" --> H
    H -- "⌘W / red light" --> HID([Window hidden · app keeps running])
    H -- "⌘Q while armed" --> QC["Quit confirmation"]
    QC -- Quit --> X([Exit · agents fail closed])
    QC -- Cancel --> H
```
`*` "Agents" replaces "Mandates" in track B. In track A the second tab is hidden (see 03 §3).

### 4.3 Proposed app state machine

```mermaid
stateDiagram-v2
    [*] --> Booting
    Booting --> LoadError: load failed (code)
    Booting --> FirstRun: NotFound
    Booting --> Home: Loaded
    LoadError --> Booting: Try again
    LoadError --> FirstRun: Reset confirmed (file → .bak)
    FirstRun --> Setup: Set up protection
    FirstRun --> Home: Not now
    state Setup {
        [*] --> Budget
        Budget --> PerOrder: Continue (valid)
        PerOrder --> Budget: Back
        PerOrder --> Review: Continue (valid, ≤ budget)
        Review --> PerOrder: Back
        Review --> Arming: Arm / Sign
        Arming --> Review: failure (error inline, draft kept)
    }
    Setup --> Home: Armed ✓ (ceremony)
    Setup --> Home: Esc / Not now (draft kept for this run)
    Home --> Home: edits via sheets
    Home --> QuitConfirm: ⌘Q && armed
    QuitConfirm --> Home: Cancel
    QuitConfirm --> [*]: Quit
```

### 4.4 Protection status (derived, shown in the appbar pill)

Severity order, highest first. The pill always shows the single most severe state. Its popover lists every agent.

| Status (pill text) | Condition | Colour token | Dot | Primary action in pill popover |
|---|---|---|---|---|
| **Blocked · Engine offline** | B: `:8787` health fails or ME unreachable (`BLOCKED`) | `--danger #fa4c36` | solid | Retry connection |
| **Revoked** | B: any agent `REVOKED` | `--danger` | solid | View agent |
| **Paused · Security event** | B: any agent `PAUSED` | `--danger` | pulsing 1×/2 s | Review incident |
| **Action needed · N** | B: `pendingOrders.length > 0` (`HELD`) | `--warn #e8a65a` | solid | Review N orders |
| **Not protected** | no saved limits (A) / no mandate (B) | `--warn` | hollow | Set up protection |
| **Setup incomplete** | some setup steps done | `--warn` | hollow | Continue setup |
| **Per-order review** | B: `PER_ORDER` (key removed) | `--neutral #b8b2af` | solid | — |
| **Protected** | B: all `ACTIVE` | `--ok #8fc9a3` | solid | — |
| **Preview armed** | A: limits saved, no engine | `--neutral` + "Preview" tag | solid | What preview means |

The vermilion header glow (`style.css:18`) follows the pill's severity: no glow for ok or neutral, a vermilion glow only for danger.

---

## 5. Page and component transition specification

### 5.1 Pages

| Page | Entry conditions | Exit conditions | Enter transition | Exit transition | State on exit |
|---|---|---|---|---|---|
| **Boot** (no visible UI; shows the app shell) | App process start | Backend load resolves or rejects | Shell painted on first frame (appbar + skeleton cards, `#080708`) | n/a (the shell *is* Home) | — |
| **Load error** | Load rejects with a code | Try again / Reset confirmed | 180 ms fade, `--ease-out` | 140 ms fade, `--ease-in` | none |
| **First run · Welcome** | Load = NotFound **and** `firstRunDismissed` not set | Set up / Not now | 240 ms fade + 8 px rise | 160 ms fade | `firstRunDismissed=true` on Not now (persisted) |
| **Setup (3 steps)** | From Welcome, banner CTA, or pill "Set up" | Armed / Esc / Not now | Sheet 220 ms (see 5.2); step-to-step: 180 ms horizontal 16 px slide + fade, direction-aware | 160 ms | Drafts kept in memory for the session; discarded on relaunch |
| **Home** | Loaded, or Setup done, or Welcome dismissed | — (root) | Returning user: 180 ms fade, no stagger. After first arming: ripple from the Arm button, then the existing 460 ms stagger (**first time only**) | — | Last tab persisted; window frame persisted |

### 5.2 Overlays

| Component | Type | Appears when | Trigger | Enter | Dismiss triggers | Exit | Focus |
|---|---|---|---|---|---|---|---|
| **Account** | Popover (280 px) | Avatar clicked | click / Enter / Space | 160 ms opacity + scale .96→1 from the anchor, `--ease-out` | Esc, click outside, a choice made | 120 ms, `--ease-in` | First item gets focus; on close, focus returns to the avatar |
| **Currency** | Popover (existing) | Trigger clicked | — | existing glass (quick tempo) | Esc, outside, select | existing | Returns to the trigger |
| **Edit limit** (budget / per-order) | Sheet (420 px, window-modal) | Row "Edit" | click / Enter | 220 ms opacity + translateY 8→0 + scale .985→1 | Cancel, Esc, Save ✓ | **140 ms** reverse (new; today exit is instant) | First field; on close, back to the row's Edit |
| **Review** | Step 2 of the same sheet (not a second dialog) | Continue clicked in Edit | — | Content crossfade 160 ms inside the sheet; the sheet's height animates 200 ms | Back (to edit), Esc (closes all), Save | 140 ms | Primary button |
| **Authorisation** | Sheet, **priority overlay** | `HELD` event arrives | system | 220 ms. If another sheet is open, the event is **queued** and the pill shows "Action needed". The current sheet is not interrupted. | Approve once / Decline / Esc (= later) | 140 ms | **Decline** is the default button (Enter). **Approve once** needs an explicit click or ⌘↩, never plain Enter. |
| **Quit confirmation** | Alert sheet | ⌘Q while armed | — | 180 ms | Quit / Cancel / Esc (= Cancel) | 120 ms | Cancel is the default |
| **Setup banner** | Inline strip under the H1 | status ∈ {Not protected, Setup incomplete} | state | height 0→auto 200 ms + fade | Setup complete | 200 ms collapse | — |
| **Inline error (amount)** | Reserved row (min-height 18 px) | Invalid commit attempt | Enter / blur | Opacity 120 ms, **no layout shift** | Valid input / Esc | 120 ms | `aria-describedby` |
| **Saved confirmation** | Inline label swap "Draft → Saved ✓" | Save resolves | — | GlassSwap blur-in 250 ms | 2 s, then settles to "Saved" | — | Screen-reader announcement only |

### 5.3 Component visibility rules

| Component | Visible when | Hidden when |
|---|---|---|
| Launch "Enable protection" button | **Never as a gate.** It is reused as the **Arm** button on Setup step 3 | — |
| Setup banner / "Set up" CTA | Status is `Not protected` or `Setup incomplete` | Setup complete |
| "Setup required" strip button | **Removed** (replaced by the banner) | — |
| "View settings" button | **Removed** (F-06) | — |
| Protection panel per-row "Edit" | Hover or focus-within of the row, and always for keyboard users (`:focus-visible`) | — |
| Review button in Budget card | **Removed.** Editing happens in the Edit sheet, which contains Review. If inline editing is kept (trade-off 7.1), visible only when `draft ≠ saved` | `draft == saved` |
| Mandates / Agents tab | Track B with ≥1 agent; or always in track B with an empty state | Track A (hidden) |
| Activity card on Overview | Always; empty state explains what will appear | — |
| Preview tag | Track A builds | Track B with a live engine |
| Dock badge | `HELD` count > 0 | count = 0 |

### 5.4 State persistence and restoration

| State | Persist across relaunch | Across tab switch | Across Account popover | Reset when |
|---|---|---|---|---|
| Saved budget / unit | ✅ (exists) | ✅ | ✅ | Reset settings |
| Per-order limit | ✅ (new) | ✅ | ✅ | Reset settings |
| Unsaved draft (amount text, slider) | ❌ | ✅ (today: entry text lost because the tab unmounts) | ✅ (today: lost because Home unmounts) | Cancel, Esc in sheet, relaunch |
| Setup step reached | ❌ (re-derived from saved data) | n/a | n/a | — |
| `firstRunDismissed` | ✅ | — | — | Reset settings |
| Selected tab | ✅ | — | ✅ | — |
| Scroll position per tab | ❌ | ✅ | ✅ | relaunch |
| Window size and position | ✅ (`tauri-plugin-window-state`) | — | — | — |
| Activity / audit log | ✅ (append-only) | ✅ | ✅ | Never by the UI (only "Reveal log in Finder") |
| Demo sign-in provider | ❌ (demo) | ✅ | — | Sign out, relaunch |

### 5.5 Edge cases and exceptions

| Situation | Expected behaviour |
|---|---|
| Repeated clicks on Arm / Save / Approve | Already guarded (`writing`, `starting` refs, `aria-disabled`). Keep this, and apply the same guard to Approve/Decline with the order ID as the idempotency key. |
| Save fails (disk) | Sheet stays open, draft kept, inline error with the reason and "Try again". Exists today; keep it. Add the backend reason. |
| Backend slow (>300 ms) | Status pill shows a spinner and "Loading…". Never a blocking full-screen gate. |
| Backend slow during Save (>800 ms) | Button label → "Saving…" (exists). After 8 s: "Still saving… Cancel" (cancel only drops the UI wait; the write is atomic). |
| Engine goes offline while Home is open (B) | Pill → "Blocked · Engine offline" within ≤2 s (poll every 2 s while visible, every 15 s while hidden). Approve buttons are disabled with a tooltip. |
| HELD event while a sheet is open | Queued. Pill shows "Action needed · N". When the current sheet closes, the Authorisation sheet opens **only if the window is focused**; otherwise it waits for focus. |
| HELD event while window hidden | macOS notification "Atlas wants to buy 600 USDT BTC: held (over 500 cap)" with Review. The Dock badge shows the count. Clicking it opens the window with the sheet. |
| Reduced motion | All transitions become 0–120 ms opacity only. The ripple is skipped; the ✓ still shows for 300 ms (existing `main.tsx` logic is correct in spirit). |
| Window at minimum 820×560 | Single-column layout. Toolbar stays 52 px. Cards stack. The sheet stays 420 px (fits). |
| Insufficient permissions (app data dir unwritable) | LoadError / Save error with code `DIR_UNAVAILABLE` and the path, plus "Reveal in Finder". |
| Second launch while running | Focus the existing window (`tauri-plugin-single-instance`). |

---

## 6. Authorisation flow (track B, the core of the product)

```mermaid
sequenceDiagram
    autonumber
    participant Eng as Local engine (:8787)
    participant App as Desktop app
    participant OS as macOS
    actor Owner
    Eng-->>App: poll /api/state → Atlas.pendingOrders=[ord-7] (HELD, OVER_PER_ORDER_CAP)
    App->>App: pill = "Action needed · 1", Dock badge 1
    alt window hidden or unfocused
        App->>OS: notification "Atlas: 600 USDT BTC held (over 500 cap)"
        Owner->>OS: click notification
        OS->>App: focus window
    end
    App->>Owner: Authorisation sheet (order, rule, revision, remaining budget)
    alt Decline (default, Enter)
        Owner->>App: Decline
        App->>Eng: POST /api/orders/ord-7/confirm {approved:false}
    else Approve once (⌘↩ or click)
        Owner->>App: Approve once
        App->>Eng: POST /api/orders/ord-7/confirm {approved:true}
        Eng-->>App: 200 ALLOWED or 403 (revoked or blocked meanwhile)
    else Esc
        Owner->>App: Decide later (stays HELD)
    end
    App->>App: activity += event, pill re-derived, next queued order (if any) shown
```

Authorisation sheet content, top to bottom:
1. Title: **"Atlas wants to place an order"** · agent avatar.
2. Big line: **BUY 600 USDT · BTC/USDT · OKX Spot** (tabular numerals, 32 px).
3. Why held: **"Over per-order limit (500 USDT)"**, quoting the rule from the mandate and showing `rev 1 · 0x3fa…c2` in monospace, 12 px, with a copy button.
4. Effect if approved: "Remaining budget 1,800 → 1,200 USDT".
5. Buttons: `Decline` (default) · `Approve once`.
6. Footnote: "Approving does not change your mandate."

`PAUSED` and `REVOKED` do **not** use this sheet. They are not decisions about a single order. They show as a **red banner** under the H1 with "Review incident" (opens Activity filtered to that incident) and, for PAUSED, **Resume agent…**, which needs a confirmation sheet whose copy states what triggered the pause.

---

## 7. Trade-offs considered

### 7.1 Inline budget editing vs. Edit sheet
- **Inline (today):** fast and tactile, and the hero number and slider are the brand moment. But a dashboard card full of live controls invites accidental edits, needs a separate Review button, and duplicates the Review sheet.
- **Sheet:** one decision surface, consistent with other limits (per-order, mandates), and clean read-only cards.
- **Recommendation: hybrid.** The Overview card stays **read-only**: hero number, unit, "Saved locally · 14:02". Clicking the number or "Edit" opens the Edit sheet, which contains **the same hero, slider and currency picker** (the brand moment moves into the sheet) with Review as its second step. This removes F-09's blast radius, the Review-button disabled-state confusion, and the "Draft" label on the dashboard.

### 7.2 Blocking setup wizard vs. checklist on Home
- **Wizard:** guarantees ordering (per-order ≤ budget; sign after limits) but hides the product.
- **Checklist only:** explorable, but first-run users land on an empty dashboard (today's problem).
- **Recommendation:** a **skippable** 3-step setup sheet launched from the Welcome screen, plus a persistent **setup banner** on Home until complete. The steps depend on each other, so the sheet enforces order, and "Not now" respects users who want to look around first.

### 7.3 Window close = quit vs. hide
- **Quit** matches single-window utility apps, but contradicts a "protection active" promise.
- **Hide** matches background security tools (Little Snitch, 1Password) and macOS menu-bar behaviour.
- **Recommendation:** hide on ⌘W, confirm on ⌘Q when armed. A menu-bar extra (status dot + "Open 0xVETO" + pending count) is a good next step, but not required for this release.
