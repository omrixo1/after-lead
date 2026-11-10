/**
 * Jetons de mouvement After Lead (partagés marchand + admin).
 * Durées : fast 120 ms, base 200 ms, slow 300 ms (miroir CSS dans motion.css).
 * Courbes : standard / emphasized / exit.
 * Ressorts : snappy (indicateurs), gentle (listes), drawer (panneaux), thumb (interrupteurs).
 * Seuls `transform` et `opacity` sont animés sur les chemins chauds.
 */
export const MOTION_DURATION = {
  fast: 0.12,
  base: 0.2,
  slow: 0.3,
} as const

export const MOTION_EASE = {
  standard: [0.2, 0, 0, 1] as const,
  emphasized: [0.3, 0, 0, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
}

export const MOTION_SPRING = {
  snappy: { type: 'spring', stiffness: 500, damping: 35 } as const,
  gentle: { type: 'spring', stiffness: 300, damping: 30 } as const,
  drawer: { type: 'spring', stiffness: 420, damping: 40 } as const,
  thumb: { type: 'spring', stiffness: 700, damping: 32 } as const,
}

/** Décalage entre deux éléments d’un menu qui s’ouvre. */
export const MOTION_STAGGER_MS = 15

/** Au-delà, les listes/tableaux n’animent plus chaque ligne. */
export const MOTION_MAX_ANIMATED_ROWS = 100

/** Transition « instantanée » quand les animations sont réduites/désactivées. */
export const MOTION_INSTANT = { duration: 0 } as const

export const MOTION_TRANSITION = {
  fast: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.standard } as const,
  base: { duration: MOTION_DURATION.base, ease: MOTION_EASE.standard } as const,
  slow: { duration: MOTION_DURATION.slow, ease: MOTION_EASE.emphasized } as const,
  exit: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit } as const,
}
