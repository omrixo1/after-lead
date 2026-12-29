import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Info, Loader2, X, XCircle } from 'lucide-react'
import { useEffect, useSyncExternalStore, useState } from 'react'

import { cn } from '../cn'
import { Z_LAYER } from '../z-layers'
import { IconButton } from '../components/button'
import { useMotionEnabled } from '../motion/motion-env'
import { MOTION_DURATION, MOTION_EASE, MOTION_TRANSITION } from '../motion/tokens'
import {
  dismissToast,
  getToasts,
  subscribeToasts,
  type ToastItem,
  type ToastTone,
} from './toast-store'

const TONE_CLASS: Record<ToastTone, string> = {
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/90 dark:text-emerald-50',
  error:
    'border-red-200 bg-red-50 text-red-950 dark:border-red-500/30 dark:bg-red-950/90 dark:text-red-50',
  warning:
    'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/90 dark:text-amber-50',
  info: 'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-500/30 dark:bg-sky-950/90 dark:text-sky-50',
  loading:
    'border-surface-border-strong bg-surface-3 text-neutral-900 dark:text-neutral-50',
}

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'loading') return <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
  if (tone === 'success') {
    return (
      <svg className="size-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden>
        <circle cx="8" cy="8" r="7" className="stroke-emerald-600/30 dark:stroke-emerald-300/30" strokeWidth="1.5" />
        <path
          d="M4.5 8.2 L7 10.5 L11.5 5.5"
          className="al-icon-check-draw stroke-emerald-700 dark:stroke-emerald-200"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (tone === 'error') return <XCircle className={cn('size-4 shrink-0 al-shake')} aria-hidden />
  if (tone === 'warning') return <AlertTriangle className="size-4 shrink-0" aria-hidden />
  return <Info className="size-4 shrink-0" aria-hidden />
}

function ToastCard({
  item,
  dismissLabel,
  rtl,
}: {
  item: ToastItem
  dismissLabel: string
  rtl: boolean
}) {
  const enabled = useMotionEnabled()
  const [paused, setPaused] = useState(false)
  const [progressKey, setProgressKey] = useState(0)

  useEffect(() => {
    setProgressKey((k) => k + 1)
  }, [item.id, item.durationMs, item.tone, item.message, item.count])

  useEffect(() => {
    if (item.sticky || item.tone === 'loading' || item.durationMs <= 0) return
    if (paused) return
    const id = window.setTimeout(() => dismissToast(item.id), item.durationMs)
    return () => window.clearTimeout(id)
  }, [item.id, item.sticky, item.tone, item.durationMs, paused, progressKey])

  const showProgress = !item.sticky && item.tone !== 'loading' && item.durationMs > 0
  const remaining = item.durationMs

  return (
    <motion.div
      layout={enabled}
      initial={enabled ? { opacity: 0, y: rtl ? 0 : -12, x: rtl ? 12 : 0, scale: 0.98 } : false}
      animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      exit={
        enabled
          ? {
              opacity: 0,
              y: -8,
              x: rtl ? 16 : -16,
              transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit },
            }
          : { opacity: 0, transition: { duration: 0 } }
      }
      transition={enabled ? MOTION_TRANSITION.base : { duration: 0 }}
      drag={enabled ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.65}
      onDragEnd={(_, info) => {
        if (Math.abs(info.offset.x) > 72) dismissToast(item.id)
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={cn(
        'pointer-events-auto relative w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border px-3.5 py-2.5 text-body-md shadow-lg',
        TONE_CLASS[item.tone],
        item.tone === 'error' && 'al-shake',
      )}
      role="status"
      aria-live={item.tone === 'error' ? 'assertive' : 'polite'}
    >
      <div className="flex items-start gap-2">
        <ToastIcon tone={item.tone} />
        <p className="min-w-0 flex-1 leading-5">
          {item.message}
          {item.count > 1 ? (
            <span className="ms-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/10 px-1.5 text-body-xs font-semibold tabular-nums dark:bg-white/15">
              ×{item.count}
            </span>
          ) : null}
          {(item.actions?.length ? item.actions : item.action ? [item.action] : []).map((action) => (
            <button
              key={action.label}
              type="button"
              className="ms-2 font-medium underline-offset-2 hover:underline"
              onClick={() => {
                action.onClick()
                dismissToast(item.id)
              }}
            >
              {action.label}
            </button>
          ))}
        </p>
        <IconButton
          icon={<X className="size-3.5" />}
          label={dismissLabel}
          variant="ghost"
          size="icon-sm"
          className="size-6 shrink-0 opacity-60 hover:opacity-100"
          onClick={() => dismissToast(item.id)}
        />
      </div>
      {showProgress ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-black/5 dark:bg-white/10">
          <div
            key={`${item.id}-${progressKey}`}
            className={cn('al-toast-progress h-full bg-current opacity-40', paused && 'is-paused')}
            style={{ animationDuration: `${remaining}ms` }}
          />
        </div>
      ) : null}
    </motion.div>
  )
}

/**
 * Global toast viewport — mount once under MotionRoot (merchant + admin).
 * Desktop: top-end. Mobile: bottom-end.
 */
export function ToastHost({
  dismissLabel = 'Close',
  rtl = false,
}: {
  dismissLabel?: string
  rtl?: boolean
}) {
  const items = useSyncExternalStore(subscribeToasts, getToasts, getToasts)
  const visible = items.slice(0, 3)

  return (
    <div
      className={cn(
        Z_LAYER.toast,
        'pointer-events-none fixed flex flex-col gap-2 p-3',
        'top-3 end-3 max-sm:top-auto max-sm:bottom-3 max-sm:end-3 max-sm:start-3',
      )}
      aria-label="Notifications"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {visible.map((item) => (
          <ToastCard key={item.id} item={item} dismissLabel={dismissLabel} rtl={rtl} />
        ))}
      </AnimatePresence>
    </div>
  )
}

export function useToastItems(): ToastItem[] {
  return useSyncExternalStore(subscribeToasts, getToasts, getToasts)
}
