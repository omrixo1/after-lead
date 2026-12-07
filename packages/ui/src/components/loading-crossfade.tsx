import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { cn } from '../cn'
import { isColdBoot } from '../motion/cold-boot'
import { useMotionEnabled } from '../motion/motion-env'
import { useBatchedReveal } from './reveal-batch'
import { RevealOnMountProvider, useRevealOnMount } from './reveal-on-mount'

const CROSSFADE_MS = 150
/** Same as the skeleton bars' CSS hold: a skeleton gone sooner was never seen. */
const SKELETON_VISIBLE_AFTER_MS = 250
/** Skeleton painted from its first frame (no 250 ms hold). */
const NO_HOLD_STYLE = { ['--skeleton-delay' as string]: '0ms' } as CSSProperties

/**
 * True when a skeleton mounted now must paint from its first frame: cold boot, or an ancestor
 * just swapped its own skeleton for this content (a second hold would blink the card empty).
 */
function useSkeletonNoHold(): boolean {
  const afterParentSkeleton = useRevealOnMount()
  const [noHold] = useState(() => afterParentSkeleton || isColdBoot())
  return noHold
}

/**
 * For pages whose skeleton is an early return: true for the 150 ms after a skeleton that was
 * actually on screen gives way to the content. The page then lays the same skeleton over its
 * content with `.skeleton-crossfade-out` (and `--skeleton-delay: 0ms`) and fades its content
 * in with `.content-reveal`.
 */
export function useSkeletonExit(skeletonShown: boolean): boolean {
  const motion = useMotionEnabled()
  const sinceRef = useRef<number | null>(null)
  const noHoldRef = useRef(false)
  const [exiting, setExiting] = useState(false)

  useLayoutEffect(() => {
    if (skeletonShown) {
      if (sinceRef.current == null) {
        sinceRef.current = Date.now()
        noHoldRef.current = isColdBoot()
      }
      setExiting(false)
      return
    }
    const since = sinceRef.current
    sinceRef.current = null
    if (since == null || !motion) return
    if (!noHoldRef.current && Date.now() - since < SKELETON_VISIBLE_AFTER_MS) return
    setExiting(true)
    const id = setTimeout(() => setExiting(false), CROSSFADE_MS)
    return () => clearTimeout(id)
  }, [skeletonShown, motion])

  return exiting
}

/**
 * Skeleton → content swap for one section, at the same position.
 *
 * While `loading`, the skeleton sits in the flow (it must have the section's real height).
 * When data arrives the content takes its place and fades in (150 ms) while the same skeleton
 * node, now laid over the top, fades out (120 ms) — zero layout shift. In-app, a skeleton still
 * in its 250 ms hold stays invisible, so fast loads only show the content. On cold boot, or when
 * the section mounts right after a parent skeleton, the first load paints the skeleton from its
 * first frame (never an empty card). Content that is there on first render (cache) appears
 * without any fade. Charts that replace the skeleton play their reveal (`useRevealOnMount`);
 * cached ones show their final state.
 */
export function LoadingCrossfade({
  loading: loadingProp,
  skeleton,
  children,
  className,
  batch = true,
}: {
  loading: boolean
  skeleton: ReactNode
  children: ReactNode
  className?: string
  /** Join the reveal batch (see `useBatchedReveal`). Off when the caller already passes a batched flag. */
  batch?: boolean
}) {
  const batchedLoading = useBatchedReveal(batch && loadingProp)
  const loading = batch ? batchedLoading : loadingProp
  const motion = useMotionEnabled()
  const noHold = useSkeletonNoHold()
  const [prevLoading, setPrevLoading] = useState(loading)
  const [fading, setFading] = useState(false)
  const [sawLoading, setSawLoading] = useState(loading)
  /** Only the load the section mounted with skips the hold (and keeps it through its fade-out). */
  const [skeletonNoHold, setSkeletonNoHold] = useState(loading && noHold)

  if (prevLoading !== loading) {
    setPrevLoading(loading)
    setFading(!loading && motion)
    if (loading) {
      setSawLoading(true)
      setSkeletonNoHold(false)
    }
  }

  useEffect(() => {
    if (!fading) return
    const id = setTimeout(() => setFading(false), CROSSFADE_MS)
    return () => clearTimeout(id)
  }, [fading])

  return (
    <div className={cn('relative', className)}>
      {loading ? null : (
        <div className={fading ? 'content-reveal' : undefined}>
          <RevealOnMountProvider value={sawLoading}>{children}</RevealOnMountProvider>
        </div>
      )}
      {loading || fading ? (
        <div
          aria-busy={loading || undefined}
          aria-hidden={loading ? undefined : true}
          className={fading ? 'skeleton-crossfade-out absolute inset-x-0 top-0' : undefined}
          style={skeletonNoHold ? NO_HOLD_STYLE : undefined}
        >
          {skeleton}
        </div>
      ) : null}
    </div>
  )
}
