# After Lead — exact Shopify admin look (measured 2026-12-04)

Measured live from the current Shopify admin (computed styles + the button/badge component stylesheets).
This REPLACES the button / card / badge / nav values of `style-spec-polaris-feel.md` (that file used the
older 2024 Polaris look: square-ish 8px buttons, 12px cards — Shopify no longer looks like that).
Keep: After Lead orange only as brand accent (logo, active marker, focus, checkbox, links-on-hover).

## 0. What changed vs our current tokens (the reason it doesn't "feel" like Shopify)
| element | After Lead now | Shopify now |
|---|---|---|
| Buttons | 8px radius, flat #303030 with bevel lines | **pill (9999px)**, 28px, primary #101010 with radial highlights + soft drop shadow |
| Secondary button | white + grey bevel border | white **pill** with 1px 7% ring + very soft glow, hover **#dddddd** |
| Press | translateY(.5px) | **scale(.97)**, 400ms cubic-bezier(.2,.8,0,1) |
| Cards | 12px radius, 1px ring | **20px radius**, ring 0 0 2px rgba(0,0,0,.24) + 3 very soft glows |
| Filter/search bar | square field | **pill bar 36px** (white, card shadow) |
| Pagination | buttons row | **pill 40px** "‹ 1–50 ›" |
| Badges | 20px, 8px radius, pastel | 20px, 8px radius, **stronger tones** (see §4), neutral = rgba(0,0,0,.08) |
| Sidebar | #1a1a1a, items 32px radius 8 | **#0a0a0a**, 220px, items **30px radius 13**, hover white 6%, active white 11% + inner glow |
| Main panel | inset 8px, radius 16 | **inset 4px**, radius 16 |
| Table rows | 40px with dividers | **33px, no row dividers**, hover #f7f7f7, header 31px #f7f7f7 |
| Text | Inter 13px | Inter 13px/20px, **letter-spacing -0.13px** (−1%), buttons 12px/16px 500 |

## 1. Neutrals (light) — exact Shopify vars
bg #ffffff · surface #ffffff · surface-hover #f7f7f7 · surface-active #f2f2f2 · surface-secondary #f7f7f7 ·
surface-tertiary #f2f2f2 · fill #f2f2f2 · fill-hover #ebebeb · fill-active #dddddd · fill-secondary #ebebeb ·
border #dddddd · border-secondary #f2f2f2 · border-tertiary #c0c0c0 ·
text #101010 · text-secondary #4a4a4a · text-disabled #a6a6a6 · icon #101010 · icon-secondary #606060 ·
inverse/shell #0a0a0a · success text #078d4e · link oklch(.484 .2413 262.8) (we use text color + orange hover instead).

Dark mode (Shopify has none — derived, same structure): shell #050505, panel #141414, surface-hover #1c1c1c,
fill #232323, fill-hover #2b2b2b, fill-active #333, border rgba(255,255,255,.10), text #f2f2f2, text-secondary #a3a3a3.

## 2. Typography
Inter (ShopifyInter equivalent). Body 13px/20px 400, letter-spacing -0.13px. Medium 450 for nav, 500 for buttons/badges,
600 for titles. Card title 13px/16px 600 (-0.13px). Big KPI value 20px/20px 600 (-0.1px). Delta 11px/20px 650 green #078d4e.
Axis 12px/20px. Buttons 12px/16px 500, letter-spacing -0.12px. Badges 12px/18px 500.

## 3. Buttons (all: height 28px, padding 6px 12px, radius 9999px, gap 6px)
Motion: transition background-color, box-shadow, transform 400ms cubic-bezier(.2,.8,0,1). Press: transform scale(.97).
- **Primary**
  background: radial-gradient(50% 50% at 50% 0%, rgba(255,255,255,.2) 0%, rgba(255,255,255,0) 100%),
              radial-gradient(49.59% 37.11% at 50.41% 101.56%, rgba(255,255,255,.15) 0%, rgba(255,255,255,0) 66.46%), #101010;
  box-shadow: 0 1px .5px -.5px rgba(0,0,0,.13), 0 1px 2px -.5px rgba(0,0,0,.13), 0 4px 6px -2px rgba(0,0,0,.13),
              0 2px 3px -1.5px rgba(0,0,0,.13), inset 0 0 4px 1px #101010, inset 0 0 4px 2px rgba(255,255,255,.1),
              inset 0 0 12px -6px rgba(255,255,255,.75);
  color #fff. Hover: base colour #0a0a0a (same gradients/shadow). Active: #0a0a0a, text #dddddd, scale(.97).
  Disabled: bg rgba(0,0,0,.13), text #fff, no shadow.
  Dark mode: invert → base #f2f2f2, text #101010, same gradient highlights at 60% strength.
- **Secondary**: background #fff; box-shadow 0 0 0 1px rgba(0,0,0,.07), 0 2px 20px rgba(0,0,0,.03),
  0 5px 20px rgba(0,0,0,.03), 0 8px 60px rgba(0,0,0,.03); text #101010.
  Hover: background #dddddd, shadow none. Active/open: #d0d0d0, shadow none, scale(.97).
  Dark: bg #232323, ring rgba(255,255,255,.10), hover #333, active #3a3a3a.
- **Tertiary / ghost**: transparent; hover rgba(0,0,0,.08); active rgba(0,0,0,.13). Icon-only tertiary icon colour #606060 (active #303030).
  Dark: hover rgba(255,255,255,.08), active rgba(255,255,255,.13).
- **Icon button**: 28×28 pill, same variants.
- **Brand CTA (optional, max 1 per screen)**: same shape as primary with orange base instead of #101010.

## 4. Badges (height 20px, radius 8px, padding 1px 6px — 1px 6px 1px 4px with icon, gap 4px, icon 16px, 12px/18px 500)
| tone | bg | text | use in After Lead |
|---|---|---|---|
| neutral | rgba(0,0,0,.08) (in tables .05) | #4a4a4a | Livrée, Imprimée, Réimprimée, tags |
| info | #8ce1f8 | #01596f | Expédiée, En livraison, En cours |
| success | #b3f782 | #214b03 | Confirmée, Payée/Encaissée |
| warning | #ffbf80 | #6f2e01 | En attente, Paiement en attente |
| critical | #ffd0cc | #7e100c | Annulée, Retour, En retard |
| caution | #ffe45c | #574100 | À étiqueter, Adresse incomplète, Attente colis |
| read-only | transparent | #4a4a4a, 400 | "Pas appelé" style hints |
Icons are status shapes: incomplete = ring, partially = half ring, complete = filled dot (Livrée dot green #5ecb10).
Dark: keep hue, bg at ~30% luminance (e.g. info #0b4a5c / text #8ce1f8), neutral rgba(255,255,255,.10) / #d4d4d4.

## 5. Surfaces
- Shell (behind everything): #0a0a0a. Sidebar width 220px. Main panel: #fff, radius 16px, margin 4px (top/right/bottom), sidebar side 0.
- Card: #fff, radius 20px, no border, box-shadow 0 0 2px rgba(0,0,0,.24), 0 2px 12px rgba(0,0,0,.02),
  0 4px 16px rgba(0,0,0,.02), 0 4px 48px rgba(0,0,0,.02). Dark: #1c1c1c + 0 0 0 1px rgba(255,255,255,.08).
- Filter/search bar above tables: pill, height 36px, #fff, card shadow; inside: view selector ("Toutes ⌄") + search icon + text.
- Pagination: pill 40px, #fff, card shadow; "‹  1–50  ›" text 12px/500 #4a4a4a.
- Floating action bar (bulk / assistant): pill radius 28px, height 50px, #fff, pop shadow.
- Grouped list rows (breakdowns): alternate rows #f7f7f7 radius 8px, padding 4px 6px, 41px high.

## 6. Sidebar navigation
- Items: height 30px, radius 13px, padding 0 8px, text 13px 450 #dcdcdc, icon 16px #dcdcdc.
- Hover: background rgba(255,255,255,.06).
- Active: background rgba(255,255,255,.11), text #fcfcfc, box-shadow inset 0 0 0 1px rgba(255,255,255,.02),
  inset 0 1px 1px rgba(255,255,255,.06), inset 0 0 12px 1px rgba(255,255,255,.06), 0 1px 2px rgba(0,0,0,.1), 0 0 0 1px rgba(0,0,0,.1).
  After Lead keeps a 2px orange marker on the left of the active item.
- Counter pill: 20px, radius 8px, bg rgba(255,255,255,.15), text #dcdcdc 12px/500.
- Search field: height 36px, radius 13px, bg rgba(255,255,255,.12), placeholder #a6a6a6, ⌘K hint pill.
- Sub-items indented 28px, same height/radius, text #b5b5b5 → active #fcfcfc.

## 7. Tables
Header row 31px, bg #f7f7f7, text 12px 500 #4a4a4a, sortable header buttons with 6px padding; first/last header cells radius 8px.
Body rows 33px, bg #fff, NO divider lines, hover #f7f7f7, selected #f2f2f2 (After Lead: light orange tint allowed).
Cell padding 0 12px. Order number 13px 600. Secondary text #4a4a4a. Tags = neutral badges.

## 8. Charts (unchanged from v1, confirmed)
Line #13acf0 2px, comparison dotted lighter, horizontal grid only, dark tooltip #1b1b1b radius 8 with value chips,
legend dots, delta 11px 650 green #078d4e / red, card title 13/16 600 with dotted underline, value 20/20 600.

## 9. Motion
- Buttons / controls: 400ms cubic-bezier(.2,.8,0,1) on background, shadow, transform; press scale(.97).
- Layout (panel, sidebar): 400–500ms cubic-bezier(.2,.8,0,1).
- Hover-only colour changes on rows/nav: 150ms cubic-bezier(.25,.1,.25,1).
- Width changes: 250ms cubic-bezier(.25,.1,.25,1).
- prefers-reduced-motion: no scale, keep colour fades.

## 10. Typography — exact scale (measured from Shopify admin tokens + rendered elements)
Font: Shopify uses "ShopifyInter" = their build of Inter, variable weight 100–900. We use **Inter Variable**
(@fontsource-variable/inter, already installed) — same design; do NOT download/hotlink Shopify's font files.
Arabic: Shopify falls back to **Noto Sans Arabic** (installed: @fontsource/noto-sans-arabic) → use it instead of IBM Plex Sans Arabic
so Arabic customer names in tables match the Latin rhythm.
Global rendering: `font-feature-settings: "calt" 0` (contextual alternates OFF), `-webkit-font-smoothing: antialiased`,
`-moz-osx-font-smoothing: grayscale`, `text-rendering: optimizeLegibility`. Tabular numbers only where numbers align
(money, counts, KPIs, tables): `font-variant-numeric: tabular-nums` on those elements, not globally.

Semantic tokens (size / line-height / weight / letter-spacing):
| token | value | used for |
|---|---|---|
| display-large | 29px / 36px / 500 / -0.02em | rare hero numbers |
| display-medium | 26px / 32px / 500 / -0.02em | — |
| display-small | 22px / 28px / 500 / -0.02em | empty-state titles, big modal titles |
| heading-large | 15px / 22px / 500 / -0.01em | settings section titles, modal titles |
| heading-medium | 13px / 20px / 500 / -0.01em | card titles, sub-headings |
| heading-small | 12px / 18px / 500 / -0.005em | small group labels |
| page title (h1) | 13px / 28px / 500 / -0.02em (-0.26px) | "Commandes", "Analytique" (yes: page titles are 13px) |
| body-large | 15px / 22px / 400 / 0 | long text, onboarding |
| body-medium (DEFAULT) | 13px / 20px / 400 / -0.01em (-0.13px) | table cells, forms, paragraphs, order #, money |
| body-small | 12px / 18px / 400 / -0.005em | secondary lines, helper text |
| body-x-small | 11px / 14px / 400 / 0 | timestamps in dense places |
| details-text | 12px / 16px / 400 | captions, footnotes |
| button-label | 12px / 16px / 500 / -0.01em (-0.12px) | every button, segmented tabs, filter pills |
| input-label | 13px / 20px / 500 | form labels |
| input-label-small | 12px / 16px / 400 | compact labels |
| input-value | 13px / 20px / 400 | inputs, selects, search |
| badge | 12px / 18px / 500 / -0.01em | badges, counters |
| table header | 12px / 18px / 500 / 0, colour #4a4a4a | column headers |
| nav item | 13px / 20px / 450 / -1%, #dcdcdc → active 500 #fcfcfc | sidebar |
| nav sub-item | 13px / 20px / 450, #a6a6a6 | sidebar children |
| nav section label | 12px / 16px / 500, #a6a6a6 | "Canaux de vente", "Apps" |
| KPI label | 13px / 16px / 600 / -0.13px + dotted underline | KPI strip, chart card titles |
| KPI value (strip) | 13px / 20px / 600 / -0.005em | KPI strip values |
| chart big value | 20px / 20px / 600 / -0.1px | chart card headline value |
| delta | 11px / 20px / 650 / 0, green #078d4e / red | ↗ 12% |
| period / small control | 12px / 20px / 400 | "Aujourd'hui" selector |
Weights used: 400 regular, 450 nav, 500 medium (headings, buttons, labels), 600 semibold (KPI/chart titles, numbers), 650 deltas only.
NEVER use 700/800 anywhere in the app UI. Order numbers in tables are 400 (not bold) in Shopify; After Lead keeps 500 for #ref (scan-friendly) — one exception.
Letter-spacing densities: dense -0.005em, denser -0.01em, densest -0.02em.
