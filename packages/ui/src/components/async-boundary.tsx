import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Loader2 } from 'lucide-react'

import { cn } from '../cn'
import { isColdBoot } from '../motion/cold-boot'
import { useMotionEnabled } from '../motion/motion-env'
import { Button } from './button'
import { useBatchedReveal } from './reveal-batch'
import { RevealOnMountProvider, useRevealOnMount } from './reveal-on-mount'

export const ASYNC_DELAY_MS = 250
export const ASYNC_MIN_SKELETON_MS = 300
export const ASYNC_TIMEOUT_MS = 10_000

type Phase = 'blank' | 'skeleton' | 'content' | 'error'

/**
 * Frontière de chargement unique (marchand + admin).
 *
 * Règles :
 * - dans l’app, le skeleton n’apparaît que si le chargement dépasse `delayMs`
 *   (250 ms) — aucun flash sur les chargements rapides ; au démarrage à froid ou
 *   juste après le skeleton d’un parent, il est là dès la première image ;
 * - une fois affiché, il reste au moins `minSkeletonMs` (300 ms) ;
 * - après `timeoutMs` (10 s) ou sur erreur, un état d’erreur avec
 *   « Réessayer » remplace le skeleton — jamais de skeleton infini ;
 * - un re-chargement avec du contenu déjà affiché garde le contenu visible
 *   avec un petit spinner (pas de retour au skeleton) ;
 * - la transition skeleton → contenu est un fondu croisé sur place : le contenu
 *   entre en 150 ms (`.async-boundary-enter`) pendant que le skeleton, posé
 *   par-dessus, s’efface en 120 ms (`.skeleton-crossfade-out`).
 */
export function AsyncBoundary({
  loading: loadingProp,
  error,
  onRetry,
  skeleton,
  children,
  delayMs = ASYNC_DELAY_MS,
  minSkeletonMs = ASYNC_MIN_SKELETON_MS,
  timeoutMs = ASYNC_TIMEOUT_MS,
  errorTitle = 'Impossible de charger…',
  errorMessage,
  retryLabel = 'Réessayer',
  className,
}: {
  loading: boolean
  error?: unknown
  onRetry?: () => void
  skeleton: ReactNode
  children: ReactNode
  delayMs?: number
  minSkeletonMs?: number
  timeoutMs?: number
  errorTitle?: string
  errorMessage?: string
  retryLabel?: string
  className?: string
}) {
  const loading = useBatchedReveal(loadingProp)
  const afterParentSkeleton = useRevealOnMount()
  // Cold boot / right after a parent skeleton: no delay, the skeleton is there from the first frame.
  const [mountedAt] = useState(() =>
    loading && (afterParentSkeleton || isColdBoot()) ? Date.now() : null,
  )
  const noHold = mountedAt !== null
  const [phase, setPhase] = useState<Phase>(loading ? (noHold ? 'skeleton' : 'blank') : 'content')
  const [entered, setEntered] = useState(false)
  const [skeletonFading, setSkeletonFading] = useState(false)
  const motion = useMotionEnabled()
  const hasContentRef = useRef(false)
  const skeletonShownAtRef = useRef<number | null>(mountedAt)
  const loadingSinceRef = useRef<number | null>(mountedAt)

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []

    // Network / API-down: keep skeleton (global banner handles messaging).
    const status =
      error != null && typeof error === 'object'
        ? (error as { status?: number }).status
        : undefined
    const code =
      error != null && typeof error === 'object'
        ? (error as { code?: string }).code
        : undefined
    const quietNetwork =
      status === 0 ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      code === 'NETWORK_ERROR'

    if (error && !quietNetwork && !hasContentRef.current) {
      setPhase('error')
      return
    }

    if (loading) {
      if (hasContentRef.current) {
        // Re-fetch : contenu conservé + spinner (géré au rendu).
        setPhase('content')
        return
      }
      if (loadingSinceRef.current === null) loadingSinceRef.current = Date.now()
      const elapsed = Date.now() - loadingSinceRef.current
      setPhase((current) => (current === 'skeleton' ? current : 'blank'))
      if (skeletonShownAtRef.current !== null) {
        setPhase('skeleton')
      } else if (elapsed < delayMs) {
        timers.push(
          setTimeout(() => {
            skeletonShownAtRef.current = Date.now()
            setPhase('skeleton')
          }, delayMs - elapsed),
        )
      } else {
        skeletonShownAtRef.current = Date.now()
        setPhase('skeleton')
      }
      const remainingTimeout = timeoutMs - elapsed
      if (remainingTimeout > 0) {
        timers.push(setTimeout(() => setPhase('error'), remainingTimeout))
      } else {
        setPhase('error')
      }
      return () => timers.forEach(clearTimeout)
    }

    // Chargement terminé.
    loadingSinceRef.current = null
    const finish = () => {
      const skeletonWasShown = skeletonShownAtRef.current !== null
      hasContentRef.current = true
      skeletonShownAtRef.current = null
      setPhase('content')
      setEntered(true)
      if (skeletonWasShown && motion) setSkeletonFading(true)
    }
    if (skeletonShownAtRef.current !== null) {
      const shownFor = Date.now() - skeletonShownAtRef.current
      if (shownFor < minSkeletonMs) {
        timers.push(setTimeout(finish, minSkeletonMs - shownFor))
        return () => timers.forEach(clearTimeout)
      }
    }
    finish()
    return () => timers.forEach(clearTimeout)
  }, [loading, error, delayMs, minSkeletonMs, timeoutMs, motion])

  useEffect(() => {
    if (!skeletonFading) return
    const id = setTimeout(() => setSkeletonFading(false), 150)
    return () => clearTimeout(id)
  }, [skeletonFading])

  if (phase === 'error') {
    return (
      <div
        role="alert"
        className={cn(
          'flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-body-md text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
          className,
        )}
      >
        <p className="font-medium">{errorTitle}</p>
        {errorMessage ? <p className="text-red-700 dark:text-red-300">{errorMessage}</p> : null}
        {onRetry ? (
          <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
            {retryLabel}
          </Button>
        ) : null}
      </div>
    )
  }

  if (phase === 'skeleton') {
    return (
      // The delay already ran here: the bars' own 250 ms CSS hold must not add to it.
      <div aria-busy="true" className={className} style={{ ['--skeleton-delay' as string]: '0ms' }}>
        {skeleton}
      </div>
    )
  }

  if (phase === 'blank') {
    return <div aria-busy="true" className={className} />
  }

  const refetching = loading && hasContentRef.current
  return (
    <div className={cn('relative', className)}>
      <div className={entered ? 'async-boundary-enter' : undefined}>
        <RevealOnMountProvider value={entered}>{children}</RevealOnMountProvider>
      </div>
      {skeletonFading ? (
        <div
          aria-hidden
          className="skeleton-crossfade-out absolute inset-x-0 top-0"
          style={{ ['--skeleton-delay' as string]: '0ms' }}
        >
          {skeleton}
        </div>
      ) : null}
      {refetching ? (
        <span
          aria-hidden
          className="absolute right-2 top-2 inline-flex size-6 items-center justify-center rounded-full bg-white/85 shadow-sm dark:bg-neutral-900/85"
        >
          <Loader2 className="size-3.5 animate-spin text-neutral-500" />
        </span>
      ) : null}
    </div>
  )
}
