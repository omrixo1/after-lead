/**
 * Max content width of the wide report pages (Finance, Analytique hub). Shared with their skeleton
 * frames (`components/skeletons/route-skeletons.tsx`) so the skeleton → page swap never shifts.
 */
/** Analytique / Finance content rail — 1280 centred. */
export const REPORT_PAGE_MAX_W = 'max-w-[1280px]'
/**
 * @deprecated Prefer {@link PAGE_SCROLL_PAD} on the overflow scroller (padding must be
 * inside overflow:auto or card shadows clip). Kept as `px-6` for sticky headers / rails.
 */
export const ANALYTICS_PAGE_PAD = 'px-6'

/**
 * Canonical page-body padding — lives INSIDE the overflow scroller
 * (24 px L/R, 8 px top, 32 px bottom) so card soft shadows never clip.
 */
export const PAGE_SCROLL_PAD = 'px-6 pt-2 pb-8'
/** Minimum bleed for drawers, side panels, nested card strips (8 px). */
export const SCROLL_SAFE_PAD = 'p-2'
