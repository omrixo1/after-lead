/**
 * Shared page layout tokens — padding lives INSIDE overflow scrollers so card
 * soft shadows never clip. Operational pages are full-bleed (no max-width rail).
 */

/**
 * Fluid horizontal gutters: 16 (<768) / 20 (768–1279) / 24 (≥1280) / 32 (≥1920).
 * All arbitrary `min-[…]` so Tailwind sorts by breakpoint (named md/xl can override
 * a later min-[1920px] otherwise). Use alone on sticky headers / tab bars.
 */
export const PAGE_GUTTER_X =
  'px-4 min-[768px]:px-5 min-[1280px]:px-6 min-[1920px]:px-8'

/**
 * Canonical page-body padding — INSIDE the overflow scroller
 * (fluid L/R, 8 px top, 32 px bottom).
 */
export const PAGE_SCROLL_PAD = `${PAGE_GUTTER_X} pt-2 pb-8`

/**
 * @deprecated Prefer {@link PAGE_GUTTER_X} / {@link PAGE_SCROLL_PAD}.
 * Kept as an alias so sticky rails that imported ANALYTICS_PAGE_PAD keep working.
 */
export const ANALYTICS_PAGE_PAD = PAGE_GUTTER_X

/**
 * @deprecated Report pages are full width. Empty string so residual `cn(..., REPORT_PAGE_MAX_W)`
 * call sites stay harmless until cleaned up.
 */
export const REPORT_PAGE_MAX_W = ''

/** Readable measure for text-only / settings form blocks. */
export const FORM_CONTENT_MAX_W = 'max-w-[720px]'

/** Settings v2 content column: 28×40 padding, 1040 px measure. */
export const SETTINGS_SCROLL_PAD = 'px-10 py-7'
export const SETTINGS_CONTENT_MAX_W = 'max-w-[1040px]'

/** Minimum bleed for drawers, side panels, nested card strips (8 px). */
export const SCROLL_SAFE_PAD = 'p-2'

/**
 * Auto-fit operational card grid (KPIs, hub tiles). Columns follow width;
 * incomplete last rows stretch via 1fr tracks.
 * ≈1 col <600 · 2 @600–999 · 3 @1000–1439 · 4 @1440–1919 · 5–6 above.
 */
export const CARD_AUTO_GRID =
  'grid grid-cols-[repeat(auto-fill,minmax(clamp(260px,22vw,340px),1fr))] items-stretch gap-4 min-[1920px]:gap-5'

/**
 * Chart pair grid: stack until the container can give each chart ≥560 px
 * (parent must be `@container`). Full-row charts omit this and span alone.
 */
export const CHART_PAIR_GRID =
  'grid grid-cols-1 items-stretch gap-4 @min-[1160px]:grid-cols-2 min-[1920px]:gap-5'
