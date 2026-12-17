import { ChevronDown } from 'lucide-react'
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react'

import { cn } from '../cn'
import { softTone, type SoftTone } from '../theme/tokens'
import { StatusProgressIcon, type StatusProgress } from './status-progress-icon'

export type { StatusProgress }

type StatusPillBase = {
  label: ReactNode
  tone?: SoftTone
  /** Couleur custom (ex. étape workflow) — remplace le tone. */
  color?: string | null
  /**
   * Custom leading icon (alerts keep Lucide). Ignored when `progress` is set
   * unless you pass `progress={undefined}` and an icon.
   */
  icon?: 'check' | ReactNode
  /** Lifecycle progress glyph — preferred over per-status Lucide icons. */
  progress?: StatusProgress | null
  /** Secondary label colour (Annulée / Injoignable). */
  muted?: boolean
  className?: string
  /**
   * Native title / tooltip. Pass only when it adds info beyond the visible
   * label (e.g. « Depuis 3 j · par Dali »). Never the same string as `label`.
   */
  title?: string
}

export type StatusPillProps = StatusPillBase &
  (
    | ({ interactive?: false } & Omit<HTMLAttributes<HTMLSpanElement>, 'color'>)
    | ({ interactive: true } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'>)
  )

/**
 * Soft status badge §4 (Shopify admin 2026):
 * h-24px, radius 8, pad, gap 4, text-badge. Width hugs content (w-fit).
 * Interactive: badge is the hit target — own-tone hover/active (120 ms),
 * chevron fades in, focus ring in the badge tone. No grey CellTrigger chrome.
 */
export const StatusPill = forwardRef<HTMLButtonElement | HTMLSpanElement, StatusPillProps>(
  function StatusPill(
    {
      label,
      tone = 'neutral',
      color,
      interactive = false,
      icon,
      progress,
      muted = false,
      className,
      title,
      ...rest
    },
    ref,
  ) {
    const soft = softTone[tone]
    const showProgress = progress === 'incomplete' || progress === 'partial' || progress === 'complete'
    const hasLeadingIcon = showProgress || icon != null

    const classes = cn(
      // h-[24px]: fixed badge height across density rem scaling (Shopify table status).
      'al-status-crossfade group/pill text-badge inline-flex h-[24px] w-fit max-w-full shrink-0 items-center gap-1 rounded-lg border border-transparent pe-2',
      hasLeadingIcon ? 'ps-1.5' : 'ps-2',
      !color && soft.wrap,
      muted && 'text-content-secondary',
      interactive &&
        cn(
          'cursor-pointer transition-colors duration-[120ms] ease-out',
          'focus-visible:outline-none',
          !color && soft.hover,
          !color && soft.active,
          !color && soft.open,
          !color && soft.focus,
          color &&
            'hover:brightness-[0.96] active:brightness-[0.92] data-[state=open]:brightness-[0.96] dark:hover:brightness-[1.12] dark:active:brightness-[1.18] dark:data-[state=open]:brightness-[1.12] focus-visible:ring-2 focus-visible:ring-current/35',
        ),
      className,
    )

    const style = color
      ? {
          background: `color-mix(in srgb, ${color} 22%, var(--al-pill-mix, #ffffff))`,
          color: muted ? undefined : color,
          borderColor: 'transparent',
        }
      : undefined

    const body = (
      <>
        {showProgress ? (
          <StatusProgressIcon progress={progress} />
        ) : icon === 'check' ? (
          // typography-ignore: icon/badge glyph size
          <span className="inline-flex size-3.5 shrink-0 items-center justify-center text-[10px]" aria-hidden>
            ✓
          </span>
        ) : icon ? (
          <span
            aria-hidden
            className="inline-flex size-3.5 shrink-0 items-center justify-center [&_svg]:size-3.5 [&_svg]:stroke-[2]"
          >
            {icon}
          </span>
        ) : null}
        <span className={cn('truncate', muted && 'text-content-secondary')}>{label}</span>
        {interactive ? (
          // Reserve width so hover ▾ does not widen the badge.
          <span className="inline-flex size-3 shrink-0 items-center justify-center" aria-hidden>
            <ChevronDown
              className={cn(
                // !opacity beats global svg.lucide { opacity: 0.8 } in merchant-app.
                'size-3 !opacity-0 transition-opacity duration-[120ms]',
                'group-hover/pill:!opacity-70 group-focus-visible/pill:!opacity-70',
                'group-data-[state=open]/pill:!opacity-70',
              )}
            />
          </span>
        ) : null}
      </>
    )

    if (interactive) {
      const buttonProps = rest as ButtonHTMLAttributes<HTMLButtonElement>
      return (
        <button
          ref={ref as Ref<HTMLButtonElement>}
          type="button"
          title={title}
          className={classes}
          style={style}
          data-slot="status-badge"
          data-interactive=""
          {...buttonProps}
        >
          {body}
        </button>
      )
    }

    const spanProps = rest as HTMLAttributes<HTMLSpanElement>
    return (
      <span
        ref={ref as Ref<HTMLSpanElement>}
        title={title}
        className={classes}
        style={style}
        data-slot="status-badge"
        {...spanProps}
      >
        {body}
      </span>
    )
  },
)
