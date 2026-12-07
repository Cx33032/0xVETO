# 04: Visual design

> Values were measured from CSS [Code] and screenshots at 820, 1180 and 1600 px [Run]. Native macOS rendering (SF Pro optical sizes, vibrancy) was **not** observed. Chromium in Linux fell back to a different sans-serif, so judgments about letterforms are excluded.

---

## 1. Design language: verdict

**Keep:** the warm graphite base (`#050505` / `#080708` / `#171618`), the cream foreground (`#f5f1eb` / `#f6f0e6`), the vermilion `V` mark (`#ff482f` / `#fa4c36`), bold numerals with tight tracking, pill-shaped glass controls, and the dot-grid backdrop on launch. Together they form a recognisable identity, with none of the generic purple-gradient crypto look.

**Where it drifts toward generic or "AI-generated" patterns** (each is fixable without changing the identity):
1. **Fluid web typography** (`clamp(…, vw, …)` on almost every size). The UI scales like a marketing page. Native apps keep type fixed and let layout absorb the space.
2. **An icon in front of every card title** (layers, gear, history), drawn at 22–31 px. That is a template habit. Icons in titles should carry meaning (status), not decoration.
3. **Oversized card titles** (23 px at 1180, 31 px at 1600) that compete with the page H1.
4. **Confetti-like celebration** after a settings save.
5. **Large, loosely filled cards**: the Settings card has ~160 px of empty space, and the Activity card is 200 px tall to say "No activity yet".
6. **A red radial glow at the top of the window** that is decorative, not tied to any state. In a security product, red near the status area reads as alarm.

---

## 2. Typography

### 2.1 Current scale vs. window width [Code `style.css`]

| Role | CSS | 820 px | 1180 px | 1600 px |
|---|---|---:|---:|---:|
| H1 page title | `clamp(31px,2.7vw,47px)` 700, −.042em | 31 | 31.9 | **43.2** |
| H2 card title | `clamp(19px,1.95vw,31px)` 660, −.035em | 19 | 23.0 | **31.2** |
| Hero number | `clamp(42px,4.5vw,76px)` 730, −.052em | 42 | 53.1 | **72** |
| Status strip | `clamp(14px,1.3vw,21px)` | 14 | 15.3 | 20.8 |
| Settings rows | `clamp(14px,1.3vw,20px)` | 14 | 15.3 | 20 |
| "Local demo" label | `clamp(13px,1.22vw,18px)` 540 | 13 | 14.4 | **18** |
| Tabs (glass kit) | fixed 13 px | 13 | 13 | 13 |
| Buttons (glass kit) | fixed 13–15 px | 13–15 | 13–15 | 13–15 |
| Activity table | fixed 14 / 12 px | 14 | 14 | 14 |

**Problems**
- At 1600 px the **"Local demo" label (18 px) is larger than the tab labels (13 px) beside it**, and settings rows (20 px) dwarf their own buttons (14 px) [Run evidence/11]. Fixed-size controls next to fluid text is the clearest sign of a web layout.
- The hierarchy ratio between H1 and H2 is only **1.39×** at both 1180 and 1600. Card titles read almost as loud as the page title.
- −.042em to −.052em tracking suits 40 px and above, but it is applied to 31 px headings, where SF Pro Display already tracks tighter. **[Inferred]** this looks cramped at the lower clamp bound.
- Weights 540, 550, 650, 660 and 730 rely on variable-font interpolation. On SF Pro these resolve, but they make the scale harder to reason about. Use 400, 500, 600 and 700.

### 2.2 Proposed fixed scale (SF Pro, 4 px rhythm)

| Token | Size / line-height | Weight | Tracking | Use |
|---|---|---|---|---|
| `--t-hero` | 56 / 60 | 700 | −0.035em | Budget hero (card) |
| `--t-hero-sheet` | 44 / 48 | 700 | −0.03em | Amount in sheets (today 43 px, keep it close) |
| `--t-title` | 26 / 32 | 700 | −0.022em | Page H1 (or status sentence) |
| `--t-headline` | 17 / 22 | 600 | −0.01em | Card titles, sheet titles |
| `--t-body` | 13 / 18 | 400 | 0 | Rows, copy (macOS default) |
| `--t-body-strong` | 13 / 18 | 600 | 0 | Row values |
| `--t-callout` | 15 / 20 | 500 | −0.005em | Status sentence, banner |
| `--t-caption` | 12 / 16 | 400 | 0 | Range labels, timestamps, table headers |
| `--t-mono` | 12 / 16 SF Mono | 400 | 0 | Hashes, IDs |

Keep `font-variant-numeric: tabular-nums` (already global). Do not scale with `vw`. Larger windows get more whitespace and wider tables, not bigger type.

---

## 3. Layout, spacing and alignment

### 3.1 Measured issues [Run 1180×760]

| Item | Today | Issue |
|---|---|---|
| Toolbar height | `clamp(74px,6.3vw,100px)`: 74 px at 1180, 100 px at 1600 | ~40% taller than a macOS unified toolbar (52 px). Costs vertical space (F-14), and traffic lights are likely off-centre **[Inferred]** |
| Toolbar right edge vs. content right edge | Avatar right edge ≈ 1145 px; cards end at 1094 px | **51 px misalignment**. The left side aligns within 3 px (logo 89 / cards 86) |
| Workspace width | `min(85.5%,1450px)`: 1009 px at 1180, 1368 px at 1600 | Percentage margins grow with the window; content measure becomes very wide at 1600 |
| Card padding | `clamp(21px,2.1vw,35px)` | Fluid again: 25 px at 1180, 34 px at 1600 |
| Grid gap | `clamp(12px,1.25vw,21px)` | 15 px at 1180 |
| Card min-heights | `clamp(263px,23.3vw,396px)` for budget and settings | Forces the Settings card to the budget's height, leaving ~160 px empty [Run evidence/04] |
| Activity min-height | `clamp(160px,17vw,268px)` | 200 px box for one line of empty state |
| `budget-state` indent | `calc(icon + gap)` | Clever alignment under the title text, but it depends on two clamps staying in sync |
| Dead breakpoint | `@media (max-width:760px)` | The window `minWidth` is 820 (`tauri.conf.json`), so this never applies |

### 3.2 Proposed spacing system

4 px base. Tokens: `--s-1:4px --s-2:8px --s-3:12px --s-4:16px --s-5:20px --s-6:24px --s-8:32px --s-10:40px`.

| Element | Value |
|---|---|
| Toolbar | height **52 px**; padding-left **84 px** (clears overlay traffic lights; check on hardware), padding-right **20 px**; items centred on y = 26 |
| Content column | `max-width: 1040px; margin: 0 auto; padding: 0 32px` (24 px under 960 px window width). Toolbar inner content aligns to the **window** edges, not the column. Accept the difference deliberately (Linear and Raycast do this) rather than coincidentally |
| H1 / status sentence | margin-top 20 px, margin-bottom 16 px |
| Setup banner | padding 12 px 16 px, radius 10 px, margin-bottom 16 px |
| Card | padding **24 px**, radius **14 px**, border 1 px `--edge`, gap between cards **16 px** |
| Card header → content | 16 px |
| Row (list) | min-height 44 px, padding 12 px 0, divider 1 px `#2b2729` |
| Card actions | margin-top 20 px, right-aligned, gap 8 px |
| Sheet | width 440 px, padding 24 px, radius 16 px, title → body 16 px, body → actions 24 px |
| Popover | width 280 px, padding 6 px, radius 12 px, item height 36 px |
| Grid | Overview: `grid-template-columns: 1.25fr 1fr` above 960 px; one column below. **No min-height on cards**; let content define height and align card bottoms only within the same row (`align-items: stretch` with internal `margin-top:auto` actions, as today) |

With these values the 1180×760 Overview fits without scrolling. Estimate: toolbar 52 + title 62 + banner 56 + row-1 cards ~330 + gap 16 + activity ~220 ≈ 736 px. **[Inferred]:** check after implementation.

---

## 4. Components

| Component | Current | Recommendation |
|---|---|---|
| **Primary button** | Cream glass `bg-[#f2eadf] text-[#211d1b]`, 40 px (contrast 14:1 ✅) | Keep. Use **one** primary per surface. Today the Overview shows two cream primaries side by side (Review budget + View settings) [Run evidence/04] |
| **Secondary button** | `bg-[#373135]` tinted glass | Keep |
| **Tertiary / inline** | none, so everything is a pill | Add a text button (13 px, 600, `--cream`, hover underline offset 3 px) for row "Edit" and "View all" |
| **Destructive** | none | Add for Revoke and Reset: `bg-[#3a1714] text-[#ffb4a6]`, and in confirmations only |
| **Disabled** | opacity .40 | Keep the opacity. Add `title`/tooltip with the reason. Do not render the Review button at all when there is nothing to review (01 §5.3) |
| **Status pill** (new) | — | 26 px tall, radius 13, padding 0 10 px 0 8 px, dot 7 px, `--t-caption` 600. Backgrounds: ok `#1d2a22`/text `#8fc9a3`; warn `#2e2416`/`#e8a65a`; danger `#341714`/`#ff8a77`; neutral `#232023`/`#cfc8c3` |
| **Card title icons** | 22–31 px, always | 16 px, `--muted`, or remove. Use an icon only when it carries state (shield check/alert) |
| **Range slider** | Vermilion fill `#fa4c36`, visible label "Budget in USDT" | Fill **cream `#e9e1d6`** (neutral control). Reserve vermilion for veto, danger and brand. Hide the label visually (keep the aria label); the card already titles it |
| **Currency trigger** | 48 px glass pill, no hover state | 32 px height to match field height, hover `bg-white/14`, same focus token |
| **Exact field** | Ghost field "✎ Edit amount" | In the Edit sheet, make the hero itself the input (same font, caret visible, underline 1 px on focus). Remove the second field |
| **Table (activity)** | Sticky header `#1a181a`, 14 px rows | 13 px rows, 12 px caption header, row height 36 px, timestamp column 64 px fixed, amount right-aligned tabular. Zebra not needed |
| **Empty states** | One muted line | Two lines: what will appear + why it matters. Example: "Approvals, blocks and limit changes will appear here." / "0xVETO keeps this log on this Mac." No illustration |
| **Sheet backdrop** | `rgb(0 0 0 / 70%)` | 50% + `backdrop-filter: blur(6px)` |
| **Header glow** | Always-on red radial | Neutral by default. Animate to vermilion only in danger states (01 §4.4) |

---

## 5. Colour

### 5.1 Contrast check (WCAG 2.2) [computed]

| Pair | Ratio | Result |
|---|---:|---|
| Muted `#b8b2af` on panel `#171618` | 8.61 | ✅ AAA |
| Launch status `#b3aeaa` on `#050505` | 9.27 | ✅ |
| Status dot `#85807c` on `#050505` | 5.22 | ✅ (non-text ≥3) |
| Error `#efa798` on panel | 9.15 | ✅ |
| Vermilion `#fa4c36` on panel | 5.28 | ✅ AA text |
| Cream button text `#211d1b` on `#f2eadf` | 14.02 | ✅ |
| Panel border `#454044` on panel | 1.78 | Decorative (OK). Hover `#645956` makes it clearer |
| Row divider `#484245` / `#3d3639` | 1.5–2.1 | Decorative (OK) |
| Scrollbar thumb `#6a6264` on panel | 3.04 | ✅ borderline |

Text contrast is a **strength**. No change needed.

### 5.2 Semantic tokens (add; currently missing)

```css
:root {
  --ok: #8fc9a3;       /* 9.49:1 on panel */
  --warn: #e8a65a;     /* 8.62:1 */
  --danger: #ff8a77;   /* text on dark; brand vermilion #fa4c36 for fills/marks */
  --neutral: #cfc8c3;
  --focus: #f0b9a8;    /* 11.7:1 on #080708; warm, on-brand */
}
```

Rules: vermilion belongs to the brand mark, veto/revoke actions and danger states. It must never be used for neutral controls (slider) or for decoration while the system is healthy.

---

## 6. Responsiveness across window sizes

| Window | Observation [Run] | Recommendation |
|---|---|---|
| 820×560 (min) | Two columns are kept and cramped; document 728 px, so it scrolls; settings rows wrap tightly [evidence/12] | One column below 960 px. Fixed type keeps rows legible |
| 1180×760 (default) | Scrolls 97 px; Activity cut off [evidence/04] | Fits with §3.2 values |
| 1600×1000 | Everything scales up: 31 px card titles, 72 px hero, 20 px rows; controls stay small [evidence/11] | Fixed type. Column max 1040 px; extra width becomes margin |
| Full screen / 2560 | **[Inferred]** `min(85.5%,1450px)` workspace with clamp maxima; reading lines stretch | Same as above |

---

## 7. Polish details

1. `.workspace h1:focus { outline: 0 }` (`style.css:26`) hides the programmatic focus target, which is correct for mouse users, but keyboard users then get no indication of where focus landed after a tab switch. Use `:focus-visible` on a parent landmark, or announce the change through a live region.
2. `Intl.DateTimeFormat('en-GB')` in `Overview.tsx:13` forces 24-hour time and ignores the system locale. Use `undefined` for the locale, plus `hour: 'numeric', minute: '2-digit'`.
3. The `title` attribute on the hero label ("Edit exact amount") produces a delayed native tooltip on a big number. Remove it once the hero becomes the input.
4. The brand mark is 38×36 px in both headers. At a 52 px toolbar, use **28×26 px**.
5. Token PNGs are 120×120 (`/tokens/*.png`), shown at 24 px in the trigger and 27 px in the menu (`budget-card.css:24`). The 3 px size jump between trigger and menu is visible when the menu opens. Use one size (24 px) in both. The assets are sharp enough for Retina.
6. The `liquid-glass` kit sets `focus-visible:ring-offset-2` with Tailwind's default white offset colour. Set `--tw-ring-offset-color: #080708` globally in an unlayered rule.
