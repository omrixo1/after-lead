import type { Transition, Variants } from 'framer-motion'

/** Courbe type Apple / Linear — sorties fluides et premium */
export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const

export const EASE_OUT_QUART = [0.25, 1, 0.5, 1] as const

export const revealTransition: Transition = {
  duration: 1.05,
  ease: EASE_OUT_EXPO,
}

export const revealTransitionFast: Transition = {
  duration: 0.85,
  ease: EASE_OUT_EXPO,
}

export const springSnappy: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.8,
}

export const springGentle: Transition = {
  type: 'spring',
  stiffness: 120,
  damping: 24,
  mass: 1,
}

export const springSoft: Transition = {
  type: 'spring',
  stiffness: 90,
  damping: 22,
  mass: 1.05,
}

export const viewportOnce = {
  once: true,
  amount: 0.2,
  margin: '0px 0px -6% 0px',
} as const

export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.03,
    },
  },
}

export const fadeUpBlur: Variants = {
  hidden: {
    opacity: 0,
    y: 18,
    filter: 'blur(8px)',
  },
  show: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: revealTransition,
  },
}

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: revealTransitionFast,
  },
}

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: revealTransitionFast,
  },
}

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.97, filter: 'blur(6px)' },
  show: {
    opacity: 1,
    scale: 1,
    filter: 'blur(0px)',
    transition: revealTransition,
  },
}

export const slideFromLeft: Variants = {
  hidden: { opacity: 0, x: -28, filter: 'blur(6px)' },
  show: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: revealTransition,
  },
}

export const slideFromRight: Variants = {
  hidden: { opacity: 0, x: 28, filter: 'blur(6px)' },
  show: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: revealTransition,
  },
}

export const cardReveal: Variants = {
  hidden: { opacity: 0, y: 20, filter: 'blur(6px)' },
  show: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: revealTransition,
  },
}

/** Hover CTA premium — léger lift + glow */
export const ctaHover = {
  scale: 1.02,
  y: -2,
  boxShadow: '0 12px 40px rgba(252, 90, 49, 0.45)',
  transition: springSnappy,
}

export const ctaTap = { scale: 0.98, y: 0 }
