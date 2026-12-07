# 03: Information architecture

---

## 1. Current structure [Code `Overview.tsx`, Run evidence/04, 07]

```mermaid
flowchart LR
    W[Window] --> AB[Appbar: logo · tabs · 'Local demo' + avatar]
    W --> T1[Overview]
    W --> T2[Mandates]
    W --> T3[Activity]
    T1 --> S1["Strip: 'Protection active' · 'Setup required'"]
    T1 --> C1["Total budget (editable: hero, unit, field, slider, Review)"]
    T1 --> C2["Protection settings (2 read-only rows + View settings)"]
    T1 --> C3["Recent activity (session only)"]
    T2 --> C4["'No signed mandates' + 'Local budget draft' row + Edit budget"]
    T3 --> C5["Same list as C3"]
    AB --> ACC[Account page]
```

### Content inventory: where each fact lives today

| Fact | Overview strip | Budget card | Settings card | Settings sheet | Mandates | Activity | Count |
|---|---|---|---|---|---|---|---|
| Protection state | ✅ "active" | | | ✅ "Session: Active on this Mac" | | | 2 (and they contradict "Setup required") |
| Budget amount and unit | | ✅ | | ✅ | ✅ (labelled "draft") | | **3** |
| Execution mode | | | ✅ | ✅ | | | 2 |
| Per-order limit | | | ✅ "Not set" | | | | 1, with **no way to set it** |
| Mandate state | | | | ✅ "Not signed" | ✅ "No signed mandates" | | 2 |
| Activity | | | | | | ✅ | 2 (Overview + tab, identical) |
| Environment / identity | appbar "Local demo" | | | | | | 1 |

**Diagnosis**
- Navigation depth is shallow (good). The **breadth is padding**: two of three tabs carry almost nothing (Mandates: one empty line plus a duplicated budget; Activity: a copy of the Overview card).
- Facts are **duplicated and labelled inconsistently** ("Saved locally" vs. "Local budget draft" vs. "Local budget · Draft").
- The one setting that matters most for a trading firewall, the **per-order cap**, is shown as "Not set" with **no entry point**.
- **Status is not global.** It lives in a strip on the Overview tab only. On Mandates and Activity, nothing tells the user whether they are protected. The appbar spends its right-hand side on "Local demo".
- The real domain objects (agents, mandates with revisions, held orders, incidents, ME network state; API_CONTRACT §1–2) are absent. The IA shows a settings form, not a security console.

---

## 2. Proposed structure

### 2.1 Track A: today's local scope (no new features)

```mermaid
flowchart LR
    W[Window] --> AB["Toolbar 52 px: logo · tabs · STATUS PILL · avatar"]
    W --> O[Overview ⌘1]
    W --> A[Activity ⌘2]
    O --> B0["Setup banner (only while incomplete)"]
    O --> P["Protection card: checklist + limits<br/>Budget · Per-order limit · Execution mode<br/>(row Edit → sheet)"]
    O --> R["Recent activity (last 5 · View all)"]
    AB --> PP["Status pill popover: what the state means + next action"]
    AB --> AP["Account popover"]
```

- **Mandates tab is hidden** until track B. A tab that can only say "no" is worse than no tab. If the team wants the concept visible for the demo, show it as a **locked row inside the Protection card**: "Agent mandate: Requires local signer (coming next)". That is honest and puts it in context.
- The **Protection card** merges today's Budget card and Settings card into one list of limits. The budget **hero number stays** as the visual anchor at the top of the card (keeps the identity).
- **Per-order limit gets an Edit path** (same sheet pattern as the budget, range 1–budget). This is the smallest change that makes "Setup required" finishable, and it uses an existing concept already shown in the UI. If the product wants to defer it, change the row to "Per-order limit: set with the agent mandate (coming next)" and remove "Not set".

### 2.2 Track B: connected console

```mermaid
flowchart LR
    W[Window] --> AB["Toolbar: logo · tabs · STATUS PILL (N) · avatar"]
    W --> O[Overview ⌘1]
    W --> G[Agents ⌘2]
    W --> A[Activity ⌘3]
    O --> Q["Needs your decision (HELD queue) · only when N>0"]
    O --> AG["Agents summary: Atlas ACTIVE · Iris PAUSED…"]
    O --> L["Shared budget: spent / remaining (bar)"]
    O --> R2["Recent activity"]
    G --> AD["Agent detail sheet: mandate rev, hash, caps, tools pin, Resume/Revoke status, ME link"]
    A --> F["Filters: All · Blocked · Approved · Budget changes · ME events"]
```

**Order on Overview, by urgency:** decisions needed → agents not in ACTIVE → budget consumption → history. This is the "financial product clarity" the brief asks for: the first screen answers *Am I safe? Does anything need me? How much is left?* in that order.

---

## 3. Status visibility

| Question the user has | Where it is answered today | Proposed |
|---|---|---|
| Am I protected right now? | Overview strip, which also says "Setup required" | **Toolbar status pill**, on every tab, with colour and text (01 §4.4) |
| Does anything need me? | — | Pill shows "Action needed · N", Dock badge, macOS notification, Overview "Needs your decision" block |
| Why is it in this state? | — | Pill **popover**: one sentence of cause and one action ("Atlas paused: outbound position export blocked at 14:02. Review incident") |
| What will the agent be allowed to do? | Scattered rows | The Protection card lists every limit in one place. Each row is an editable fact with the last-changed time |
| Is this real or a demo? | "Local demo" label, sheet copy "for the local demo" | One **Preview** tag next to the logo (track A) and nowhere else. Remove "for the local demo" from action copy |

**Copy rules for status**
- Use plain words: "Not protected", "Action needed". Avoid "Standby" and "Session active".
- State and cause, not mechanism: "Over per-order limit (500 USDT)", not `OVER_PER_ORDER_CAP`.
- Codes and hashes go in secondary 12 px monospace with copy-on-click, for power users and judges.

---

## 4. When security, risk and authorisation information appears

| Information | Show when | Not when |
|---|---|---|
| What 0xVETO protects against (injection, exfiltration, runaway agent) | First-run Welcome, once; then in Help | On every launch |
| Preview / not-enforcing disclaimer | Toolbar tag, always in track A | In every sheet body |
| Per-order and budget limits | Protection card, always; Authorisation sheet, as context for the decision | — |
| Mandate revision and hash | Agent detail; Authorisation footnote | On Overview |
| Held-order request | As soon as it arrives (notification if hidden) | Never as a silent badge only |
| Pause / revoke cause | Banner on Overview + pill until resolved | Auto-dismissed |
| Fail-closed explanation | Quit confirmation; "Engine offline" pill popover | — |

---

## 5. Progressive disclosure

| Level | Audience | Content |
|---|---|---|
| L0 Toolbar | Everyone, always | Status pill, tabs, identity |
| L1 Overview | Daily check | Decisions, agent states, budget left, last 5 events |
| L2 Sheets / detail | When changing something | Edit limits, Review, Authorisation, Agent detail |
| L3 Advanced (disclosure "Technical details") | Power users, judges | `grantRevision`, `mandateHash`, `toolsSha256`, ME tx links, raw rule codes |
| Preferences ⌘, | Rarely | Launch at login, notifications, data folder, reset settings |

Today L1 and L2 are mixed: editing controls sit permanently on the dashboard (slider, currency, text field). L3 does not exist. Moving editing into sheets (01 §7.1) separates the "look" view from the "change" view, which lowers cognitive load and the risk of accidental changes.

---

## 6. Naming

| Today | Problem | Proposed |
|---|---|---|
| "Security overview" (H1) | Generic | "Overview" (the tab already says it; the H1 can be dropped or used for the status sentence) |
| "Protection settings" (card and sheet) | Same name for two surfaces | "Limits" (card). The sheet goes away |
| "Total budget" | Unclear whether per day, per agent or overall | "Shared budget" (the handbook term), subtitle "Across all agents" |
| "Execution mode: Per-order review" | Engine jargon, and it is unclear that it is mode-specific | "Approval: Every order" / "Within limits" (maps to `PER_ORDER` / `ACTIVE`) |
| "Setup required" button | Not an action | Names the next step: "Set per-order limit" |
| "Local demo" / "Apple demo" | Reads as an environment name | "Preview" tag + avatar badge |
| "Budget saved locally" (activity) | Fine | Keep. Add the unit and the old → new value: "Budget 2,000 → 2,100 USDT" |
| Token "MEC · ME Hub" | Unclear for non-ME users | "MEC · Meta Earth" (confirm with the ME brand guide) |
