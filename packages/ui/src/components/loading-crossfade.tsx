import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { cn } from '../cn'
import { useMotionEnabled } from '../motion/motion-env'
import { RevealOnMountProvider } from './reveal-on-mount'

const CROSSFADE_MS = 150
/** Same as the skeleton bars' CSS hold: a skeleton gone sooner was never seen. */
const SKELETON_VISIBLE_AFTER_MS = 250

/**
 * For pages whose skeleton is an early return: true for the 150 ms after a skeleton that was
 * actually on screen gives way to the content. The page then lays the same skeleton over its
 * content with `.skeleton-crossfade-out` (and `--skeleton-delay: 0ms`) and fades its content
 * in with `.content-reveal`.
 */
export function useSkeletonExit(skeletonShown: boolean): boolean {
  const motion = useMotionEnabled()
  const sinceRef = useRef<number | null>(null)
  const [exiting, setExiting] = useState(false)

  useLayoutEffect(() => {
    if (skeletonShown) {
      if (sinceRef.current == null) sinceRef.current = Date.now()
      setExiting(false)
      return
    }
    const since = sinceRef.current
    sinceRef.current = null
    if (since == null || !motion || Date.now() - since < SKELETON_VISIBLE_AFTER_MS) return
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
 * node, now laid over the top, fades out (120 ms) — zero layout shift. A skeleton still in its
 * 250 ms hold stays invisible, so fast loads only show the content. Content that is there on
 * first render (cache) appears without any fade. Charts that replace the skeleton play their
 * reveal (`useRevealOnMount`); cached ones show their final state.
 */
export function LoadingCrossfade({
  loading,
  skeleton,
  children,
  className,
}: {
  loading: boolean
  skeleton: ReactNode
  children: ReactNode
  className?: string
}) {
  const motion = useMotionEnabled()
  const [prevLoading, setPrevLoading] = useState(loading)
  const [fading, setFading] = useState(false)
  const [sawLoading, setSawLoading] = useState(loading)

  if (prevLoading !== loading) {
    setPrevLoading(loading)
    setFading(!loading && motion)
    if (loading) setSawLoading(true)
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
        >
          {skeleton}
        </div>
      ) : null}
    </div>
  )
}
