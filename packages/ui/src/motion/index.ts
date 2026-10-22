export {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_SPRING,
  MOTION_INSTANT,
  MOTION_TRANSITION,
} from './tokens'
export { isMotionTestEnv, useMotionEnabled } from './motion-env'
export { MotionRoot } from './MotionRoot'
export { MotionPage } from './MotionPage'
export { AnimatedTabs, type AnimatedTabItem } from './AnimatedTabs'

/** SegmentedControl = AnimatedTabs en variante `pill` (même composant). */
export { AnimatedTabs as SegmentedControl } from './AnimatedTabs'
export { AnimatedList, AnimatedItem, useFreshIds } from './AnimatedList'
export { TweenNumber } from './TweenNumber'
export { AnimatedToast } from './AnimatedToast'
