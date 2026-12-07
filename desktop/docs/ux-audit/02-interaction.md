# 02: Interaction design and tactile feel

> Tags: **[Code]** · **[Run]** (headless Chromium, so frame pacing is **not** judged) · **[Inferred]**.
> I have not felt the glass physics on a trackpad or seen it at 120 Hz. Comments on "feel" are limited to timing values, sequencing and state coverage, which can be read from code and screenshots.

---

## 1. What already works (keep)

| Pattern | Where | Why it is right |
|---|---|---|
| Async action states (idle → pending → success, error label) | `GlassActionButton` used in `LaunchScreen.tsx:38-49` | Covers every state and announces them to screen readers (`role=status`) |
| Guards against repeated clicks | `main.tsx:37` (`starting` ref), `Overview.tsx:88-90` (`writing` ref), `AccountScreen.tsx:55` (`departure`) | Idempotent and correct |
| Native `<dialog>` + `showModal()` | `Overview.tsx:58-71` | Real focus trap, Esc, inert background |
| Esc blocked while saving | `Overview.tsx:183` | Prevents dismissing a write in progress |
| Focus restoration | `Overview.tsx:53-57, 72-77`, `AccountScreen.tsx:76-83` | Lands focus deliberately after every transition |
| `prefers-reduced-motion` respected and **listened to live** | `main.tsx:23-30`, `Icon.tsx:17`, all CSS | Rare, and done well |
| `inert` on layers that are leaving | `main.tsx:62`, `AccountScreen.tsx:95` | Clicks cannot land on a layer that is leaving |
| Tabular numerals and NumberFlow roll at 380 ms, `cubic-bezier(.2,.78,.24,1)` | `BudgetCard.tsx:26` | Right duration for a value change |

---

## 2. State coverage matrix

✅ designed · ⚠️ partial or inconsistent · ❌ missing. Sources are [Code] unless marked.

| Component | Hover | Pressed | Focus-visible | Disabled | Loading | Success | Error | Empty |
|---|---|---|---|---|---|---|---|---|
| GlassButton | ✅ glass swell | ✅ glass grow + pull | ⚠️ **blue `#3291FF` ring + white 2 px offset** on a dark UI (`glass-button.tsx:82`) | ⚠️ opacity .40 only | ✅ via `onClick` promise | — | — | — |
| GlassActionButton (launch) | ✅ | ✅ | ⚠️ same blue ring | ✅ | ✅ spinner | ✅ ✓ + swell | ✅ "Retry protection" [Run evidence/03] | — |
| GlassTabs | ✅ text colour 200 ms | ✅ lens | ⚠️ blue ring | — | — | — | — | — |
| Currency trigger | ❌ no hover change | ⚠️ (glass anchor) | ⚠️ **`#dc9180` ring** (`budget-card.css:21`) | ❌ | — | — | — | — |
| Exact-amount field | ❌ | — | ✅ border `#887b77` + bg | ❌ | — | — | ⚠️ text row **pushes layout** | ✅ placeholder |
| Range slider | ✅ (`cursor-grab`) | ✅ | ✅ (component) | — | — | — | — | — |
| Panels | ✅ border `#454044 → #645956` 160 ms | — | ✅ focus-within | — | — | — | — | — |
| Panel hover icon animation | ⚠️ plays on **every** card hover (`Icon.tsx:39`) | — | ✅ on focusin | — | — | — | — | — |
| Activity scroll region | — | — | ⚠️ **`#eac5b7` outline** (`style.css:12`) | — | — | — | — | ⚠️ "No activity yet": says nothing about what will appear |
| Review sheet | — | — | — | — | ✅ "Saving…" | ⚠️ sheet closes and particles play on the card | ✅ inline error, draft kept | — |
| Settings sheet | — | — | — | — | — | — | — | — |
| Mandates | — | — | — | — | — | — | — | ⚠️ "No signed mandates" with no explanation or path |

**Three different focus-ring colours** (`#3291FF`, `#dc9180`, `#eac5b7`), and the Tailwind default ring offset colour is `#fff`. That gives a white halo on a near-black UI. → `CX-15`

---

## 3. Motion audit

### 3.1 Current timing inventory [Code]

| Moment | Duration | Easing | File |
|---|---|---|---|
| Startup layer fade | 350 ms | `ease-out` | `style.css:16` |
| Launch centre / status fade on leave | 110 ms | `ease-out` | `style.css:68` |
| Home arrive (stagger 85 / 140 / 245 / 350 ms) | 460 ms | `cubic-bezier(.2,.7,.25,1)` | `style.css:71-76` |
| Hold after success before leaving | 850 ms | — | `main.tsx:23` |
| Minimum success visibility | 320 ms or until the ripple ends (950 ms after press) | — | `main.tsx:22` |
| Ripple | 950 ms | — | `DotGridBackground.tsx:6` |
| Budget review sheet in | 200 ms | `ease-out` | `budget-confirmation.css:10` |
| **Settings sheet in** | **0** (none) | — | — |
| **Any sheet out** | **0** (instant `close()`) | — | `Overview.tsx:68` |
| Saved-note particles | 850 ms (overlay removed at 900 ms) | `cubic-bezier(.15,.57,.35,1)` | `budget-confirmation.css:30`, `Overview.tsx:49` |
| Account leave delay + fade | 620 ms delay; 210 ms fade starting at 390 ms | `ease-in` | `AccountScreen.tsx:62`, `account.css:14` |
| **Tab content swap** | **0** (conditional render) | — | `Overview.tsx:144-180` |
| Number roll | 380 ms | `cubic-bezier(.2,.78,.24,1)` | `BudgetCard.tsx:26` |
| Glass label swap | 250 ms quick / 400 ms default | strong ease-out | glass kit |
| Panel border hover | 160 ms | `ease` | `style.css:32` |

### 3.2 Problems

1. **The launch-to-home sequence is too long for something that happens on every launch.** Click → ✓ → hold 850 ms → crossfade 350 ms → stagger up to 810 ms gives **~1.8–2.2 s before the last card settles**. Ceremony is fine once. Repeated on every launch it reads as latency. → Flow F-04.
2. **Asymmetric sheets.** The Review sheet animates in (200 ms) and snaps out. The Settings sheet does neither. Same `<dialog>`, different behaviour (`budget-confirmation.css:10` targets only `[data-sheet="budget"]`).
3. **Account departure waits for a ripple behind an opaque page.** Back and sign-in hold the UI for 620 ms (`AccountScreen.tsx:62`). Pressing Back should feel instant. Moving Account into a popover (F-07) removes this.
4. **Tab switches are hard cuts that unmount content.** The H1 text changes, the panels vanish and new panels appear with no continuity, while the tab lens glides smoothly. The contrast makes the content cut more noticeable.
5. **Saved-note particles (6 banknote shapes flying out)** are celebration in a security context. Linear, Raycast and Apple confirm a settings change with a quiet inline state change. Particles are best kept for genuinely rare milestones (for example, the first mandate signed).
6. **Hover-triggered icon animations on whole cards** (`Icon.tsx:39`, `pointerenter` on `[data-motion]`) fire whenever the cursor crosses a card. In a dashboard the cursor crosses cards all the time, so this becomes ambient noise. Play glyph motion only when **that card's state changes** (for example, the shield draws when status becomes Protected).
7. **Glass refraction picks up content underneath.** The currency popover refracts the vermilion slider fill through its first row [Run evidence/08], which looks like a red smear. Either raise the popover's `restFrost` and tint over high-chroma content, or temporarily lower the slider fill's chroma while the menu is open. **[Run, software GPU]:** check on a real Mac.

### 3.3 Proposed motion tokens

Put these in `style.css :root` and use them everywhere outside the vendored glass kit:

```css
:root {
  --dur-instant: 90ms;   /* colour/hover, pressed tint */
  --dur-quick:   160ms;  /* popover in, focus ring, inline error */
  --dur-base:    220ms;  /* sheet in, banner expand */
  --dur-exit:    140ms;  /* every exit is ~35% faster than its entry */
  --dur-page:    180ms;  /* tab/page crossfade, returning-user home fade */
  --dur-hero:    460ms;  /* first-arming stagger only (existing value) */
  --ease-out:    cubic-bezier(.2,.8,.2,1);   /* already used by the glass kit */
  --ease-in:     cubic-bezier(.4,0,1,1);
  --ease-inout:  cubic-bezier(.45,0,.2,1);
}
```

| Moment | Proposed |
|---|---|
| Returning-user Home | 180 ms opacity, `--ease-out`, **no stagger** |
| First arming (Setup step 3 → Home) | Keep ripple 950 ms + ✓ hold **400 ms** (was 850) + crossfade 280 ms + stagger 60 / 110 / 160 ms × 360 ms. Total ≤1.5 s, **once per install** |
| Tab switch | Outgoing 90 ms opacity → incoming 180 ms opacity + 4 px rise. Keep inactive tabs mounted (`hidden`) to keep their state |
| Sheet in / out | 220 ms in (opacity, translateY 8→0, scale .985→1) / 140 ms out (reverse). Backdrop 220 / 140 ms opacity 0→.6 |
| Popover in / out | 160 ms in from the anchor (scale .96→1, opacity) / 120 ms out |
| Inline error | 120 ms opacity in a **reserved** 18 px row; no height change |
| Save confirmation | Label "Draft" → "Saved ✓" with the existing GlassSwap (250 ms). Hold "✓" for 2 s, then "Saved · 14:02". Remove the particles (or keep them only for the first arming) |
| Status pill change | 160 ms background-colour crossfade. Dot: one 600 ms scale pulse on severity increase, none on decrease |
| Reduced motion | Everything becomes ≤120 ms opacity. Ripple off. ✓ still visible for 300 ms |

Implement exit animations for `<dialog>` with `@starting-style` and `transition-behavior: allow-discrete` (WebKit 17.4+, which is inside macOS 14's Safari 17 range), or by toggling a `data-closing` attribute and calling `close()` on `animationend`. **[Inferred]:** check `@starting-style` support in the macOS 14.0 WKWebView build. If it is missing, use the `data-closing` fallback.

---

## 4. Feedback and perceived responsiveness

| Action | Current feedback | Gap | Fix |
|---|---|---|---|
| Click Enable protection | Ripple + spinner + ✓ | Feedback is excellent, but the action is not a real action (F-01) | Move it to Arm (Setup step 3) |
| Drag slider | Hero rolls, glass thumb | Hero rolls on **every** 50-step tick during a drag, so the roll animation never settles | During an active drag, set `NumberFlow` timing to 0 (or `animated={false}`) and roll once on release |
| Type amount | Hero updates per keystroke, including **intermediate values** | F-09 | Commit on Enter or blur only |
| Review budget | Sheet | Disabled state when saved is .40 opacity with no explanation | Read-only card + Edit sheet (01 §7.1). If inline is kept, add `title="No changes to review"` |
| Save budget | "Saving…", sheet closes, particles, "Saved locally" | The confirmation happens on a card the user is not looking at, because the sheet closes first | Show "Saved ✓" inside the sheet for 400 ms, **then** close; the card label swaps at the same time |
| Sign in (demo) | Returns to Home, label "Apple demo" | No confirmation; "Apple demo" next to an avatar reads like a device name | Popover closes; avatar shows a provider badge; label "Signed in · Apple (demo)" |
| Error on launch | Red-ish text, status stays grey "Standby" | Status contradicts the error | Status pill turns amber "Couldn't start" |

---

## 5. Mouse and keyboard consistency

| Interaction | Mouse | Keyboard today | Expected keyboard |
|---|---|---|---|
| Switch tab | click | arrows inside the radiogroup (UI SDK) ✅ | **+ ⌘1 / ⌘2 / ⌘3** from anywhere |
| Open settings | 2 buttons | Tab to them | **⌘,** opens app preferences; protection edits via row Edit |
| Confirm a sheet | click | Tab + Space | **↩** = default button; **⌘↩** = primary destructive or approve; **Esc** = cancel |
| Close window | red light | ❌ none defined | **⌘W** hides; **⌘Q** quits (with confirmation when armed); **⌘M** minimise; **⌘H** hide app. Comes with the native menu |
| Account | click | Tab to avatar | + Esc closes popover (exists, on a full page) |
| Edit amount | click the hero | Tab to "Edit amount" | Hero itself is focusable in the Edit sheet; **↑/↓** ±50, **⇧↑/⇧↓** ±500 |
| Copy hash (B) | click copy | — | **⌘C** when focused |

Global keydown on `window` in `AccountScreen.tsx:85-93` will conflict with future shortcuts. Centralise shortcuts in one `useShortcuts` hook mounted at the app root, which respects `event.defaultPrevented` and open dialogs.

---

## 6. macOS conventions

| Convention | Status | Fix |
|---|---|---|
| Native menu bar (App, Edit, View, Window, Help) | **[Inferred]** No menu is defined in `main.rs`. Tauri 2 does not build a full app menu unless told to, so **Edit → Copy/Paste may not work in the amount field**. Check on hardware. | Build a menu with `tauri::menu` that includes the predefined Edit items (Undo, Cut, Copy, Paste, Select All) so ⌘C and ⌘V work in inputs, plus Settings… ⌘, and Quit ⌘Q |
| ⌘W hides, app keeps running | ❌ | `on_window_event(CloseRequested)` → `api.prevent_close(); window.hide()`; reopen from the Dock with `RunEvent::Reopen` |
| Traffic lights vertically centred in the toolbar | **[Inferred]** The header is 74–100 px tall and the logo centre is at 37–50 px, while overlay traffic lights sit near the top (~y 18–22). They are probably misaligned by about 15–30 px. | 52 px toolbar (04 §3). If needed, set the traffic-light position in the window config (check this option exists in the installed Tauri 2 version) |
| Button cursor | ❌ `cursor-pointer` on every button (`glass-button.tsx:82`, `glass-tabs.tsx:73`, `glass-action-button.tsx:309`, `BudgetCard.tsx:54`, `style.css:23`) | macOS controls use the **arrow**. Override in an unlayered rule: `[data-glass-host], [role=radio], .currency-trigger { cursor: default }`. Keep the pointer only for real links |
| Chrome text not selectable | ⚠️ Only `.appbar` and `.launch-header` disable selection | `body { user-select: none }`, then re-enable on values a user may copy (amounts, hashes, order IDs, activity rows): `.selectable { user-select: text }` |
| Double-click toolbar → zoom | ✅ (`allow-internal-toggle-maximize` + drag regions) | Keep |
| Default button highlighted in dialogs | ⚠️ Primary is cream but **Enter does not map to it**: focus goes to the first button in DOM order (Cancel) | `autoFocus` on the primary (non-destructive) button. For authorisation, default = Decline |
| Sheet attached to window | ⚠️ Centred modal with a 70% black backdrop | Acceptable for a custom-chrome app. Lower the backdrop to 50% and add `backdrop-filter: blur(6px)` so the context stays readable |
| System notifications for events that need the user | ❌ | `tauri-plugin-notification` for HELD, PAUSED and REVOKED only (01 §6) |
| Dock badge | ❌ | `set_badge_count(Some(n))` for the pending-approval count |
| Single instance | ❌ | `tauri-plugin-single-instance` → focus the existing window |
| Window frame restore | ❌ | `tauri-plugin-window-state` |

---

## 7. Layout shift and flicker inventory

| # | Where | What | Evidence | Fix |
|---|---|---|---|---|
| LS-1 | Budget card | Error row inserted → card +21 px, grid row grows, everything below moves | [Run] evidence/09 vs 04: "Review budget" moves 562 → 583 px | Reserve a `min-height:18px` row under the tools, always rendered |
| LS-2 | Budget card hero | Width changes as digits change (`2,000` → `999`), and the unit label jumps horizontally | [Run] | Expected with proportional layout. Acceptable with tabular numerals. Optionally `min-width: 6ch` on the digits block |
| LS-3 | Activity card | First save turns "No activity yet" (1 line) into a table with a header row | [Run] evidence/04 → 09_saved | Fixed min-height on the card body; table fades in at 160 ms |
| LS-4 | Launch → Home | Home mounts **under** the startup layer while `ready=false` and is revealed by opacity. No flash observed | [Run] | Keep |
| LS-5 | Account ↔ Home | Home tree unmounts and remounts, so scroll resets and glass layers re-initialise | [Code] `Overview.tsx:120` | Popover (F-07) |
| LS-6 | Glass first paint | Glass controls draw after the WebGL init; the fallback look differs (`fallback.tinted = ''`) | **[Inferred]** | On a real Mac, check for a one-frame flash of unstyled tinted buttons on cold start. If present, give tinted buttons a CSS background equal to the tint until `data-glass-ready` |
