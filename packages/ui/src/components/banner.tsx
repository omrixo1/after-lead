import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { cn } from '../cn'
import { Button } from './button'
import { useIsRtl, useMotionEnabled } from '../motion/motion-env'
import { MOTION_DURATION, MOTION_EASE, MOTION_TRANSITION } from '../motion/tokens'

export type BannerTone = 'info' | 'success' | 'warning' | 'critical'

export type BannerListItem = {
  id: string
  title?: ReactNode
  description?: ReactNode
  /** Per-row action (e.g. « Clôturer »). */
  action?: ReactNode
}

const TONE_ICON: Record<BannerTone, LucideIcon> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  critical: XCircle,
}

/**
 * Soft tinted surfaces — Shopify-style, no saturated fill.
 * Text colours meet ≥ 4.5:1 on their soft backgrounds (light + dark).
 */
const TONE_CLASS: Record<BannerTone, string> = {
  warning: cn(
    'bg-[#fff4e5] text-[#5c2c00] shadow-[0_0_0_1px_rgba(180,83,9,0.16)]',
    'dark:bg-[rgba(255,191,128,0.08)] dark:text-[#ffd9b3] dark:shadow-[0_0_0_1px_rgba(255,191,128,0.18)]',
  ),
  info: cn(
    'bg-[#e8f6fa] text-[#01596f] shadow-[0_0_0_1px_rgba(1,89,111,0.16)]',
    'dark:bg-[rgba(140,225,248,0.08)] dark:text-[#b8eef9] dark:shadow-[0_0_0_1px_rgba(140,225,248,0.18)]',
  ),
  success: cn(
    'bg-[#eef8e4] text-[#214b03] shadow-[0_0_0_1px_rgba(33,75,3,0.16)]',
    'dark:bg-[rgba(179,247,130,0.08)] dark:text-[#d4f7b0] dark:shadow-[0_0_0_1px_rgba(179,247,130,0.18)]',
  ),
  critical: cn(
    'bg-[#fff0ee] text-[#7e100c] shadow-[0_0_0_1px_rgba(126,16,12,0.16)]',
    'dark:bg-[rgba(255,208,204,0.08)] dark:text-[#ffd0cc] dark:shadow-[0_0_0_1px_rgba(255,208,204,0.18)]',
  ),
}

const TONE_ICON_CLASS: Record<BannerTone, string> = {
  warning: 'text-[#b45309] dark:text-[#ffbf80]',
  info: 'text-[#01596f] dark:text-[#8ce1f8]',
  success: 'text-[#214b03] dark:text-[#b3f782]',
  critical: 'text-[#7e100c] dark:text-[#ffb4ae]',
}

export type BannerProps = {
  tone?: BannerTone
  /** Defaults to the tone’s Lucide icon. */
  icon?: LucideIcon | false
  title: ReactNode
  /** Single-line secondary copy when there is no `items` list. */
  description?: ReactNode
  /** Multi-item mode: collapsed summary + expand list. */
  items?: BannerListItem[]
  /** Override the collapsed summary (default: join item titles/descriptions). */
  summary?: ReactNode
  actions?: ReactNode
  onDismiss?: () => void
  dismissLabel?: string
  seeLabel?: string
  hideLabel?: string
  className?: string
  /** Controlled visibility for enter/exit (default true). */
  open?: boolean
  role?: 'status' | 'alert'
  'data-testid'?: string
}

/**
 * Shopify-style alert banner — soft tint, 12px radius, icon · title · secondary · actions · dismiss.
 * Multi-item: one-line summary + « Voir » expands the list (height animation).
 */
export function Banner({
  tone = 'warning',
  icon,
  title,
  description,
  items,
  summary,
  actions,
  onDismiss,
  dismissLabel = 'Dismiss',
  seeLabel = 'View',
  hideLabel = 'Hide',
  className,
  open = true,
  role = 'status',
  'data-testid': testId,
}: BannerProps) {
  const motionOn = useMotionEnabled()
  const rtl = useIsRtl()
  const [expanded, setExpanded] = useState(false)
  const Icon = icon === false ? null : (icon ?? TONE_ICON[tone])
  const multi = Boolean(items && items.length > 0)
  const collapsedSummary =
    summary ??
    (multi
      ? items!
          .map((it) => {
            const parts = [it.title, it.description].filter(Boolean)
            return parts.length ? parts.map(String).join(' — ') : null
          })
          .filter(Boolean)
          .join(' · ')
      : description)

  const body = (
    <div
      role={role}
      data-testid={testId}
      className={cn('flex items-start gap-3 rounded-xl px-3 py-2.5', TONE_CLASS[tone])}
    >
      {Icon ? (
        <Icon
          className={cn('mt-0.5 size-4 shrink-0', TONE_ICON_CLASS[tone])}
          aria-hidden
          strokeWidth={2}
        />
      ) : null}

      <div className="min-w-0 flex-1">
        <p className="text-label">{title}</p>
        {multi ? (
          <>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p className="text-details opacity-90">{collapsedSummary}</p>
              {items!.length > 0 ? (
                <button
                  type="button"
                  className="text-button shrink-0 underline-offset-2 hover:underline"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded ? hideLabel : seeLabel}
                </button>
              ) : null}
            </div>
            <motion.div
              initial={false}
              animate={
                motionOn
                  ? { height: expanded ? 'auto' : 0, opacity: expanded ? 1 : 0 }
                  : { height: expanded ? 'auto' : 0, opacity: expanded ? 1 : 0 }
              }
              transition={motionOn ? MOTION_TRANSITION.base : { duration: 0 }}
              className="overflow-hidden"
            >
              <ul className="mt-2 space-y-1.5 border-t border-current/10 pt-2">
                {items!.map((it) => (
                  <li key={it.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {it.title ? <p className="text-label">{it.title}</p> : null}
                      {it.description ? (
                        <p className="text-details opacity-90">{it.description}</p>
                      ) : null}
                    </div>
                    {it.action ? <div className="shrink-0">{it.action}</div> : null}
                  </li>
                ))}
              </ul>
            </motion.div>
          </>
        ) : description ? (
          <div className="text-details mt-0.5 opacity-90">{description}</div>
        ) : null}
      </div>

      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-center">{actions}</div> : null}

      {onDismiss ? (
        <Button
          type="button"
          variant="tertiary"
          size="icon-sm"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className={cn('shrink-0 self-start text-current opacity-70 hover:opacity-100', rtl && 'rtl:rotate-0')}
        >
          <X className="size-3.5" aria-hidden />
        </Button>
      ) : null}
    </div>
  )

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="banner"
          initial={motionOn ? { opacity: 0, y: -4 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={
            motionOn
              ? { opacity: 0, height: 0, marginTop: 0, marginBottom: 0, y: -4 }
              : { opacity: 0, height: 0 }
          }
          transition={
            motionOn
              ? { duration: MOTION_DURATION.base, ease: MOTION_EASE.standard }
              : { duration: 0 }
          }
          // className must sit on this grid/flex child (e.g. col-span-full), not the inner tone chrome.
          className={cn('overflow-hidden', className)}
        >
          {body}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

/** Compact top-bar pill that opens a popover (caller wraps with Popover). */
export function BannerPill({
  tone = 'warning',
  count,
  label,
  className,
  ...rest
}: {
  tone?: BannerTone
  count?: number
  label: ReactNode
  className?: string
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 max-w-[14rem] items-center gap-1.5 rounded-full px-2.5 text-button shadow-[0_0_0_1px_rgba(0,0,0,0.07)] transition-colors',
        TONE_CLASS[tone],
        'hover:brightness-[0.98] dark:hover:brightness-110',
        className,
      )}
      {...rest}
    >
      <AlertTriangle className={cn('size-3.5 shrink-0', TONE_ICON_CLASS[tone])} aria-hidden />
      <span className="truncate">
        {count != null && count > 0 ? `${count} ` : null}
        {label}
      </span>
    </button>
  )
}
