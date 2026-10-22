/**
 * Jetons de mouvement After Lead (partagés marchand + admin).
 * Durées : fast 120 ms, base 180 ms, slow 260 ms.
 * Courbes : standard / emphasized / exit (cubic-bezier du brief).
 * Ressorts : snappy (500/35), gentle (300/30).
 * Seuls `transform` et `opacity` sont animés sur les chemins chauds.
 */
export const MOTION_DURATION = {
  fast: 0.12,
  base: 0.18,
  slow: 0.26,
} as const

export const MOTION_EASE = {
  standard: [0.2, 0, 0, 1] as const,
  emphasized: [0.3, 0, 0, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
}

export const MOTION_SPRING = {
  snappy: { type: 'spring', stiffness: 500, damping: 35 } as const,
  gentle: { type: 'spring', stiffness: 300, damping: 30 } as const,
}

/** Transition « instantanée » quand les animations sont réduites/désactivées. */
export const MOTION_INSTANT = { duration: 0 } as const

export const MOTION_TRANSITION = {
  fast: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.standard } as const,
  base: { duration: MOTION_DURATION.base, ease: MOTION_EASE.standard } as const,
  slow: { duration: MOTION_DURATION.slow, ease: MOTION_EASE.emphasized } as const,
  exit: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit } as const,
}
