# Loading behaviour — copied from the live Shopify admin (observed 2026-12-06, frame by frame)

## What Shopify actually does
1. **Cold boot (first load / hard refresh)**
   - Dark shell paints instantly. Sidebar skeleton: real logo, search pill (radius 10, white 12%), nav rows =
     16px rounded square + short bar (6–8px tall, radius full, white 8–10%, widths 30–60px varied).
   - Sidebar rows appear **staggered top → bottom** (~25–30 ms per row), bottom store row skeleton too.
   - Main white panel stays **plain white** — no grey blocks, no fake cards, no spinner.
   - Content then appears in one go (≈ 300–600 ms later).
   - ⚠ This only works because Shopify's content lands in < 300 ms. Ours takes seconds (COD merchants, remote DB),
     so a plain panel reads as a broken page: After Lead paints the page's skeleton frame instead (see Rules).
2. **Navigation between pages (in-app)**
   - The **previous page stays on screen** until the next page is ready; the sidebar active item switches
     immediately. No blank, no skeleton flash, no full-page swap animation.
3. **Lists (Orders)**
   - Shows **cached data immediately** (stale-while-revalidate), then swaps to fresh rows in place.
   - Only the KPI strip shows a skeleton: per KPI two **very faint thin bars** (label + value),
     #f1f1f1 on white, 8px tall, radius full — no shimmer blocks.
4. **Charts (Analytics) — corrected after a 2nd frame-by-frame capture (date change, uncached)**
   - Loading: real card chrome + thin title bar + value bar + ONE soft grey block filling the plot area
     (#e9e9e9 ↔ #ececec pulse, radius 8). No fake bars/lines inside it.
   - Then the chart frame appears first: header value + delta, y-axis labels, horizontal grid (#f2f2f2), x-axis labels, legend — plot still empty.
   - Then the lines are revealed LEFT → RIGHT (captured mid-way: line drawn up to 6 AM, rest empty), main line and
     dashed comparison line together. Estimated ≈ 0.7–0.9 s, ease-out (estimated from frames, not measured exactly).
   - When the data is already cached the line is swapped instantly, no replay of the animation.
   - Line styles: main #13acf0 2px; comparison rgba(10,151,213,.5) dash 2 6; unfinished/projected part dotted (dash 0.1 5, round caps).
5. **Filters / date changes**
   - Old numbers and charts stay, then update in place; no skeleton.

## Rules for After Lead
- **Never an empty panel, never an empty card.** Every page paints its layout immediately: page header + real card
  chrome in the final positions, with skeleton bars inside (thin bars for text / numbers, one soft grey block per chart
  plot, thin rows for tables).
- **Cold boot / reload (no cache): skeleton from the first frame — no delay.**
  - Before the bundle runs, the static shell in `index.html` already draws the topbar + the page frame for the main
    routes (Accueil, Commandes, Expédition, Analytique, Finance; a generic list frame otherwise), in rem like the app.
  - While the route's code loads, AppShell's Suspense fallback is `RouteSkeleton` (same frame, React).
  - `<html data-boot>` makes `--skeleton-delay: 0ms` until the first pointer / key press (`motion/cold-boot.ts`).
  - A section that mounts right after a parent skeleton (`useRevealOnMount()`) also skips the hold, so a card never
    blinks empty between two skeletons.
  - Page header and filter bars (period buttons, Filtres, refresh) render at full opacity right away: a refresh still
    in flight spins its icon, it is never disabled / dimmed.
- **In-app** (after the first interaction): skeleton only when there is **no cached data** AND loading takes
  **> 250 ms**. Fast loads show nothing, then content.
- Each section swaps from skeleton to content on its own (150 ms crossfade, same height, zero layout shift) — e.g. on
  Accueil the « à traiter » card and each chart card arrive independently; KPI strips keep their cells with value bars
  until their numbers arrive (never zeros).
- Skeleton look: thin bars only. Light: #f1f1f1 (on white), dark: rgba(255,255,255,.06).
  Text-line bars 8px tall (12px for big numbers), radius 9999, varied widths (40–80%).
  Animation: opacity pulse .55 → 1 → .55, 1.6 s ease-in-out, NO moving shimmer gradient.
  Cards keep their real chrome (white card, radius 20, ring) — only the text inside is skeleton.
- Charts loading: card title bar + value bar + one soft grey plot block (light #e9e9e9 / dark rgba(255,255,255,.06),
  radius 8, opacity pulse .55 → 1, 1.6 s) — never fake bars/lines. This is the only grey block allowed.
  When data arrives:
  1) the frame appears at once (150 ms crossfade with the grey block): header value + delta (rolling digits),
     y-axis labels, horizontal grid, x-axis labels, legend — plot empty;
  2) lines revealed left → right with an animated SVG clipPath rect (0 → plot width, 800 ms
     cubic-bezier(.2,.8,0,1)), main + comparison together; hover dot / tooltip off until the reveal ends;
  3) bars grow from the baseline, staggered 20 ms per bar (capped at 600 ms), 300 ms each; donut sweeps clockwise
     600 ms; sparklines use the same left → right wipe in 500 ms.
  Recharts' own animation is off (`isAnimationActive={false}`) everywhere — our reveal drives every chart type.
  Cached data / re-render / resize / theme change: no replay. A new dataset (filter, date, period, grouping): replay.
- Line styles: main #13acf0 2px; comparison rgba(10,151,213,.5) dashed 2 6; the unfinished part of the current
  period (e.g. today after the current hour) dotted 0.1 5 with round caps; future buckets are not drawn.
- Tables loading (no cache): header row real, then 8 rows of thin bars with the real column widths; row height = real row height.
- Content reveal: fade-in 150 ms (opacity 0 → 1), no slide, no scale.
- Navigation: keep the previous page (React startTransition / TanStack keepPreviousData + prefetch on nav hover);
  thin 2px top progress bar (brand orange) only if the next page takes > 400 ms.
- Cold boot: sidebar skeleton staggered (40 ms per row) + topbar + the page's skeleton frame in the panel; then each
  section fades in. Workspace switch: sidebar skeleton + plain panel under its short overlay.
- Persist TanStack Query cache (IndexedDB, per workspace, 24 h) so a reload shows the last data instantly, then
  revalidates: Accueil (`dashboard`), Commandes (`orders` list / counts), Expédition, Analytique hub (`reports`),
  sidebar counters (`orders` counts / shipBadge), Finance overview (`finance`). The current route's chunk is fetched
  alongside the app boot (`prefetchRoute` in `main.tsx`).
- prefers-reduced-motion (or the « Animations réduites » setting): no pulse, no stagger, no chart reveal — the final chart shows directly.
