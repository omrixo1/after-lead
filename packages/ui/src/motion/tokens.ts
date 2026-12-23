/**
 * After Lead motion tokens (merchant + admin).
 * Single source of truth — CSS mirror in motion.css.
 *
 * - hover colours: 120 ms ease-out
 * - press: scale .97, 160 ms cubic-bezier(0.2, 0.8, 0, 1)
 * - popover/menu: in 200 ms cubic-bezier(0.2, 0.8, 0, 1), out 100 ms; item stagger 15 ms (cap 165 ms)
 * - modal: in 220 ms, out 160 ms ease-in
 * - drawer: in 280 ms cubic-bezier(0.32, 0.72, 0, 1), out 220 ms
 * - page enter: 120 ms opacity + 4 px (no exit)
 * - charts: CHART_MOTION (documented exception)
 */
export const MOTION_DURATION = {
  /** Hover colour / border / ring */
  hover: 0.12,
  /** Press scale */
  press: 0.16,
  /** Popover / menu enter */
  pop: 0.2,
  /** Popover / menu exit */
  popOut: 0.1,
  /** Modal enter */
  modal: 0.22,
  /** Modal exit */
  modalOut: 0.16,
  /** Drawer enter */
  drawer: 0.28,
  /** Drawer exit */
  drawerOut: 0.22,
  /** Route / content enter (opacity + 4 px) */
  page: 0.12,
  /** @deprecated alias → hover */
  fast: 0.12,
  /** @deprecated alias → pop */
  base: 0.2,
  /** @deprecated */
  slow: 0.3,
} as const

export const MOTION_EASE = {
  /** Pop / modal enter, press */
  enter: [0.2, 0.8, 0, 1] as const,
  /** Drawer enter */
  drawer: [0.32, 0.72, 0, 1] as const,
  /** Modal / popover exit */
  exit: [0.4, 0, 1, 1] as const,
  /** Hover colour ease-out */
  hover: 'ease-out' as const,
  /** @deprecated aliases */
  standard: [0.2, 0.8, 0, 1] as const,
  emphasized: [0.2, 0.8, 0, 1] as const,
}

export const MOTION_SPRING = {
  snappy: { type: 'spring', stiffness: 500, damping: 35 } as const,
  gentle: { type: 'spring', stiffness: 300, damping: 30 } as const,
  drawer: { type: 'spring', stiffness: 420, damping: 40 } as const,
  thumb: { type: 'spring', stiffness: 700, damping: 32 } as const,
}

/** Menu item stagger (ms). Cap: 11 × 15 = 165 ms. */
export const MOTION_STAGGER_MS = 15
export const MOTION_STAGGER_MAX_ITEMS = 11

/** Au-delà, les listes/tableaux n’animent plus chaque ligne. */
export const MOTION_MAX_ANIMATED_ROWS = 100

/** Transition « instantanée » quand les animations sont réduites/désactivées. */
export const MOTION_INSTANT = { duration: 0 } as const

/**
 * Settings chrome (Shopify admin model). CSS mirror in motion.css.
 * ease is MOTION_EASE.enter. Reduced motion: 100 ms opacity only.
 */
export const SETTINGS_MOTION = {
  railWidth: 60,
  navWidth: 240,
  railMs: 250,
  labelsFadeMs: 150,
  enterMs: 400,
  staggerMs: 10,
  leaveMs: 150,
  activeMs: 150,
  contentFadeMs: 50,
  highlightMs: 1000,
  reducedMs: 100,
  progressDelayMs: 800,
  progressCreepMs: 6000,
  progressCompleteMs: 200,
  progressFadeMs: 300,
  progressFrom: 0.2,
  progressTo: 0.95,
} as const

export const MOTION_TRANSITION = {
  hover: { duration: MOTION_DURATION.hover, ease: MOTION_EASE.hover } as const,
  press: { duration: MOTION_DURATION.press, ease: MOTION_EASE.enter } as const,
  pop: { duration: MOTION_DURATION.pop, ease: MOTION_EASE.enter } as const,
  popOut: { duration: MOTION_DURATION.popOut, ease: MOTION_EASE.exit } as const,
  modal: { duration: MOTION_DURATION.modal, ease: MOTION_EASE.enter } as const,
  modalOut: { duration: MOTION_DURATION.modalOut, ease: MOTION_EASE.exit } as const,
  drawer: { duration: MOTION_DURATION.drawer, ease: MOTION_EASE.drawer } as const,
  drawerOut: { duration: MOTION_DURATION.drawerOut, ease: MOTION_EASE.exit } as const,
  page: { duration: MOTION_DURATION.page, ease: MOTION_EASE.enter } as const,
  /** @deprecated */
  fast: { duration: MOTION_DURATION.hover, ease: MOTION_EASE.enter } as const,
  base: { duration: MOTION_DURATION.pop, ease: MOTION_EASE.enter } as const,
  slow: { duration: MOTION_DURATION.drawer, ease: MOTION_EASE.enter } as const,
  exit: { duration: MOTION_DURATION.popOut, ease: MOTION_EASE.exit } as const,
}
