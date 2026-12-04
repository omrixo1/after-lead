# After Lead — visual spec ("Shopify admin feel", After Lead brand)

Source: measured from a live Shopify admin (Polaris) on 2026-12-04. We copy the FEEL (neutrals, density,
shadows, motion, chart style). We do NOT copy Shopify branding: no green logo, no Shopify names/icons.
After Lead orange stays as the brand accent.

## 1. Neutrals (light) — replace current slate-ish values in merchant-app/src/index.css
| token | value |
|---|---|
| app shell / sidebar bg | #1a1a1a (dark sidebar, text #e3e3e3, muted #b5b5b5) |
| main panel (content) | #ffffff, radius 16px, inset 8px from top/right/bottom of the shell |
| surface-secondary (table header, hover row, inputs-disabled) | #f7f7f7 |
| fill (secondary button hover, chips) | #f2f2f2 |
| border | #dddddd ; border-subtle #ebebeb (row dividers) |
| text | #101010 ; text-secondary #4a4a4a ; text-muted #8a8a8a |
| inverse (tooltip, toast) | #1b1b1b, text #ffffff |
| success text (deltas "↗ 12%") | #078d4e |
| critical text | #c70a24 |

Dark mode: sidebar #0f0f0f, panel #1a1a1a, surface-secondary #212121, border rgba(255,255,255,.08),
text #f1f1f1 / #a8a8a8. Same structure, no pure black panels.

## 2. Brand accent (orange) — WHERE it is used
- Logo, active sidebar item indicator, focus ring (2px, orange 40% alpha), links-on-hover, selected checkbox, progress bars.
- NOT the default primary button. Primary button = near-black (see 4). Orange buttons only for the 1 hero
  action of a flow if product wants it (e.g. "Valider le lot"). Rationale: orange everywhere kills the calm Polaris look.

## 3. Type & density
- Font: Inter (already available) 13px base, line-height 20px, weight 450 body / 550-650 headings.
- Page title 14px 650 with 16px icon left. Card title 13px 650. KPI value 20px 650, tabular-nums.
- Table: header row 30px, 12px 500 #4a4a4a, bg #f7f7f7 with 8px radius on the header strip;
  body rows 33px, 13px, divider 1px #ebebeb, hover bg #f7f7f7, NO zebra.
- Money: "TND 1 012.000" format stays (3 decimals). Use font-variant-numeric: tabular-nums everywhere numbers align.

## 4. Buttons (height 28px, radius 8px, 12-13px 550, padding 0 12px)
- Primary: bg #303030 → gradient look: background #303030; box-shadow:
  `0 -1px 0 0 #000 inset, 0 0 0 1px #000 inset, 0 .5px 0 1.5px #ffffff40 inset` ; text #fff.
  hover #1a1a1a ; active: translateY(.5px) + shadow `0 2px 0 0 #000 inset`.
- Secondary: bg #fff ; box-shadow `0 -1px 0 0 #b5b5b5 inset, 0 0 0 1px #00000017 inset, 0 .5px 0 1.5px #fff inset` ;
  text #303030 ; hover bg #f7f7f7 ; active bg #f2f2f2 + inset shadow.
- Tertiary/ghost: transparent, hover #0000000d.
- Icon buttons 28x28 same rules. Segmented "All / filters" pills = secondary style, radius 8px.
- Never use shadcn default `ring-offset` focus; use focus ring from §2.

## 5. Cards / surfaces
- Card: bg #fff, radius 12px, padding 16px, shadow-100:
  `0 1px 0 0 #1a1a1a12, inset 0 1px 0 0 #ffffff0d, 0 0 0 1px #0000000f` (no visible border line).
- Popovers / dropdowns: radius 12px, shadow-300: `0 4px 6px -2px #1a1a1a33, 0 0 0 1px #0000000f`.
- Modals: radius 16px, same shadow-300 larger (`0 20px 20px -8px #1a1a1a47`), backdrop #00000080 (no blur).
- KPI strip on list pages (Commandes, Expédition): one card, items separated by 1px dividers, each item =
  label 13px 650 + value + delta + sparkline 80x24 on the right.

## 6. Badges (pill, height 20px, radius 8px, padding 0 8px, 12px 550, 12px icon left)
| meaning | bg | text |
|---|---|---|
| neutral (Livrée/Archivée/Fulfilled-like) | #e3e3e3 | #303030 |
| attention (En attente, Paiement en attente) | #ffd6a4 | #5e4200 |
| info / in progress (En cours, Expédiée) | #a8e8f9 (strong: #7ce3ff) | #00425f |
| success (Confirmée, Payée) | #cdfee1 | #0c5132 |
| critical (Annulée, Retour) | #fed1d7 | #8e0b21 |
| warning (Injoignable) | #ffeb78 | #4f4700 |
Each badge has an icon (dot/ring/progress glyph) — status shape, not colour alone.

## 7. Motion
- Micro (hover, press, badge, checkbox): 100–150ms, cubic-bezier(.25,.1,.25,1).
- Enter (popover, dropdown, toast): 200ms, ease-out cubic-bezier(.19,.91,.38,1), from opacity 0 + translateY(4px) / scale(.98).
- Layout (sidebar collapse, panel resize, side sheet): 400–500ms cubic-bezier(.2,.8,0,1).
- Counters in sidebar ("49"): scale .25s cubic-bezier(.2,.8,0,1) when value changes.
- Skeletons: #f2f2f2 blocks, radius 6px, shimmer 1.4s linear, same size as the real content.
- Respect prefers-reduced-motion: disable transforms, keep opacity fades.

## 8. Charts (recharts) — replaces the earlier "Vercel" note, same spirit
- Primary series: #13acf0, stroke 2px, curve monotone, NO area fill on line charts (bar/donut may use fill).
- Comparison period: same hue lighter #8fd3f5, stroke 2px, strokeDasharray "2 4", rendered under the primary.
- Additional series order: #13acf0, #0a6ebd, #5c5fd8, #c55fd8, #f28c28 (orange last, so brand ≠ data by default).
- Grid: horizontal lines only, #ebebeb, 1px. No vertical grid. Axis lines hidden. Ticks 12px #616161.
- Y-axis labels "TND 200" format, 4–5 ticks; X ticks sparse (every 2h / every few days).
- Hover: vertical crosshair 1px #cccccc + 6px dot with 2px white ring on each series.
- Tooltip: bg #1b1b1b, radius 8px, padding 10px 12px, title 13px 650 white, rows = colour dot + date 12px #b5b5b5,
  value in a chip bg #ffffff1f radius 4px, 13px 550 white. No arrow, offset 12px.
- Legend: centered under chart, 8px round dot + 12px #616161 label.
- Header of every chart card: title 13px 650 with dotted underline (definition tooltip), big value 20px 650,
  delta in green/red 12px 550 with ↗/↘.
- Sparklines: 80x24, 1.5px #13acf0, comparison dotted, no axes, no tooltip.
- Donut: 14px thickness, center total 20px 650 + delta.
- "Breakdown" list cards: rows 36px, label in link blue #005bd3, value right aligned tabular, delta at far right,
  alternating #f7f7f7 bg rows allowed ONLY here.

## 9. Layout shell
- Dark sidebar 240px; items 32px high, radius 8px, active = #303030 bg + white text + orange 2px left marker.
- Main white panel radius 16px floating inside dark shell (8px gap) — top bar lives INSIDE the panel.
- Page header row: icon + title left; secondary buttons then primary right; 16px padding.
- Pagination: bottom centered, two 28px icon buttons (secondary style) "‹ ›" + "1–50 sur 1 240".
