import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  Clock,
  Copy,
  Eye,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Printer,
  RotateCcw,
  ScanLine,
  Tag,
  Trash2,
  Truck,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react'
import { formatMoney, linePackDisplay } from '@afterlead/shared'
import { SkeletonBar, skeletonBarWidth, StatusPill } from '@afterlead/ui'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@afterlead/ui/primitives/hover-card'
import { CellTrigger, dt, formatPhoneGroups, ImageThumb } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { whatsappUrl } from '@/lib/confirmation-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { splitLineTitle } from '@/lib/variant-display'
import type { OrderAction, OrderActionIcon } from '@/pages/orders/order-actions'
import { OrderLineSummary } from '@/pages/orders/OrderLineSummary'

export const ORDER_ACTION_ICON: Record<OrderActionIcon, LucideIcon> = {
  eye: Eye,
  phone: Phone,
  message: MessageCircle,
  check: Check,
  clock: Clock,
  x: X,
  package: Package,
  warehouse: Warehouse,
  printer: Printer,
  truck: Truck,
  scan: ScanLine,
  tag: Tag,
  rotate: RotateCcw,
  trash: Trash2,
  map: MapPin,
}

function telHref(phone: string) {
  const digits = phone.replace(/\D/g, '')
  const local = digits.startsWith('216') ? digits.slice(3) : digits.replace(/^0+/, '')
  return local ? `tel:+216${local}` : null
}

/** Petite icône d’action visible au survol de la ligne. */
function HoverIconLink({
  label,
  href,
  onClick,
  external,
  children,
}: {
  label: string
  href?: string
  onClick?: () => void
  external?: boolean
  children: ReactNode
}) {
  const className =
    'size-7 rounded-lg text-content-secondary transition-colors duration-[120ms] ease-out focus-visible:ring-offset-0 hover:bg-fill-hover hover:text-content active:bg-fill-active [&_svg]:size-3.5'
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <Button asChild variant="ghost" size="icon-sm" className={className}>
            <a
              href={href}
              aria-label={label}
              onClick={(e) => e.stopPropagation()}
              {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
            >
              {children}
            </a>
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className={className}
            onClick={(e) => {
              e.stopPropagation()
              onClick?.()
            }}
          >
            {children}
          </Button>
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Client : nom ; phone as second grey line when the Tél. column is folded (≤1600). */
export function OrderClientCell({
  name,
  orderNumber,
  channel,
  phone,
  onOpen,
  className,
}: {
  name: string
  /** Absent quand la colonne Réf. est affichée. */
  orderNumber?: string
  channel?: ReactNode
  /**
   * When set, rendered as a second grey line under the name (call / WhatsApp /
   * copy on hover). Used when the dedicated Tél. column is hidden (≤1600).
   */
  phone?: string
  onOpen: () => void
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <div className="flex min-w-0 items-center">
        <Button
          type="button"
          variant="ghost"
          onClick={onOpen}
          title={name}
          className={cn(
            'h-auto min-w-0 max-w-full justify-start rounded-sm border-0 px-0 py-0 text-body-md font-normal hover:bg-transparent focus-visible:ring-offset-0 active:not-aria-[haspopup]:scale-100',
            dt.primary,
          )}
        >
          <span className={dt.truncate}>{name}</span>
        </Button>
        {orderNumber ? (
          <span
            className={cn('ms-1.5 inline-flex min-w-0 shrink-[4] items-center gap-1 text-body-xs', dt.tertiary, dt.nums)}
            title={`#${orderNumber}`}
          >
            {channel}
            <span className={cn('min-w-0 font-mono', dt.truncate)}>#{orderNumber}</span>
          </span>
        ) : null}
      </div>
      {phone ? <OrderPhoneCell phone={phone} underClient /> : null}
    </div>
  )
}

/** Numéro de commande (#ref en gras). */
export function OrderRefCell({
  id,
  channel,
  onOpen,
}: {
  id: string
  channel?: ReactNode
  onOpen?: () => void
}) {
  const body = (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      {channel ? <span className="shrink-0">{channel}</span> : null}
      <span className={cn('text-body-md font-semibold tabular-nums', dt.primary, dt.nums)}>#{id}</span>
    </span>
  )
  if (onOpen) {
    return (
      <Button
        type="button"
        variant="link"
        onClick={onOpen}
        title={`#${id}`}
        className="h-auto min-w-0 justify-start rounded-sm border-0 p-0 focus-visible:ring-offset-0"
      >
        {body}
      </Button>
    )
  }
  return body
}

/**
 * Phone cell — number is always complete (nowrap, never ellipsis).
 * `underClient`: 12 px grey line under the name when the Tél. column is folded.
 */
export function OrderPhoneCell({
  phone,
  underClient = false,
}: {
  phone: string
  underClient?: boolean
}) {
  const { t } = useI18n()
  const tel = phone ? telHref(phone) : null
  if (!phone) return <span className={cn(underClient ? 'text-details' : 'text-body-md', dt.tertiary)}>—</span>
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-0.5 font-normal',
        underClient ? 'text-details' : 'text-body-md',
        dt.secondary,
        dt.nums,
      )}
    >
      <span className="shrink-0 whitespace-nowrap tabular-nums">{formatPhoneGroups(phone)}</span>
      <span
        data-cell-trigger=""
        className="inline-flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {tel ? (
          <HoverIconLink label={t('ordersUi.list.call')} href={tel}>
            <Phone aria-hidden />
          </HoverIconLink>
        ) : null}
        <HoverIconLink label={t('ordersUi.list.whatsapp')} href={whatsappUrl(phone)} external>
          <MessageCircle aria-hidden />
        </HoverIconLink>
        <HoverIconLink
          label={t('ordersUi.list.copyPhone')}
          onClick={() => void navigator.clipboard?.writeText(phone.replace(/\D/g, '') || phone)}
        >
          <Copy aria-hidden />
        </HoverIconLink>
      </span>
    </span>
  )
}

export type OrderProductItem = {
  name: string
  qty: number
  imageUrl?: string
  variant?: string
  /** Formatted unit price for the articles popover. */
  unitPrice?: string
  /** Raw unit price for pack/qty badge helper. */
  unitPriceNum?: number
  nonPhysical?: boolean
  unitsPerItem?: number
  discountPct?: number
}

function variantSuffix(variant?: string) {
  return variant && !/^default(\s*title)?$/i.test(variant.trim()) ? variant : null
}

function articleLineNames(item: OrderProductItem, fallback: string) {
  const variant = variantSuffix(item.variant)
  if (variant) return { product: item.name, variant }
  return splitLineTitle(item.name, item.variant, fallback)
}

/** Articles : OrderLineSummary (qty chip + variant) + +N ; popover au clic. */
export function OrderArticlesCell({
  items,
  count,
  lineCount,
  totalAmount,
  currency = 'TND',
}: {
  items: OrderProductItem[]
  /** Total units (sum of quantities). */
  count: number
  /** Total lines when the API truncated `items`. */
  lineCount?: number
  /** Order total for the popover footer (amount only, currency separate). */
  totalAmount?: string
  currency?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const units = Math.max(count, items.reduce((s, p) => s + (p.qty || 0), 0))
  const lines = lineCount ?? items.length
  const first = items[0]
  if (units === 0 || !first) return <span className={cn('text-body-md', dt.tertiary)}>—</span>
  const extra = Math.max(0, lines - 1)
  const names = articleLineNames(first, t('orders.productLine'))
  const pack = linePackDisplay({
    quantity: first.qty,
    unitPrice: first.unitPriceNum ?? 0,
    discountPct: first.discountPct,
    unitsPerItem: first.unitsPerItem,
  })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <CellTrigger
          showChevron
          aria-expanded={open}
          aria-label={t('ordersUi.list.viewArticles')}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-full"
        >
          <OrderLineSummary
            density="compact"
            product={names.product}
            variant={names.variant}
            qty={first.qty}
            packDisplay={pack}
            imageUrl={first.imageUrl}
            trailing={
              extra > 0 ? (
                <span
                  className={cn(
                    'inline-flex h-5 shrink-0 items-center rounded-md bg-surface-secondary px-1.5 text-body-xs font-medium',
                    dt.secondary,
                    dt.nums,
                  )}
                >
                  +{extra}
                </span>
              ) : null
            }
          />
        </CellTrigger>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[min(100vw-2rem,20rem)] gap-0 p-0"
        onClick={(e) => e.stopPropagation()}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <ul className="flex max-h-[min(70vh,22rem)] flex-col overflow-y-auto p-2">
          {items.map((p, i) => {
            const n = articleLineNames(p, t('orders.productLine'))
            const display = linePackDisplay({
              quantity: p.qty,
              unitPrice: p.unitPriceNum ?? 0,
              discountPct: p.discountPct,
              unitsPerItem: p.unitsPerItem,
            })
            const gross =
              p.unitPriceNum != null && Number.isFinite(p.unitPriceNum)
                ? formatMoney(p.unitPriceNum * (p.qty || 0), currency)
                : undefined
            const net =
              p.unitPriceNum != null && Number.isFinite(p.unitPriceNum)
                ? formatMoney(
                    p.unitPriceNum * (p.qty || 0) * (1 - Math.min(100, p.discountPct ?? 0) / 100),
                    currency,
                  )
                : undefined
            return (
              <li key={`${p.name}-${i}`} className="rounded-lg px-1 py-1.5">
                <OrderLineSummary
                  product={n.product}
                  variant={n.variant}
                  qty={p.qty}
                  unitPrice={p.unitPriceNum ?? 0}
                  currency={currency}
                  discountPct={p.discountPct ?? 0}
                  packDisplay={display}
                  grossLabel={gross}
                  netLabel={net}
                  imageUrl={p.imageUrl}
                />
              </li>
            )
          })}
          {lines > items.length ? (
            <li className={cn('px-1 py-1 text-body-xs', dt.tertiary)}>
              {t('ordersUi.list.moreItems', { count: lines - items.length })}
            </li>
          ) : null}
        </ul>
        {totalAmount ? (
          <div className="flex items-baseline justify-between gap-3 border-t border-surface-border px-3 py-2.5">
            <span className={cn('text-body-md font-medium', dt.primary)}>{t('ordersUi.list.articlesTotal')}</span>
            <span className={cn('inline-flex items-baseline gap-1 text-body-md font-normal', dt.nums, dt.primary)}>
              <span>{totalAmount}</span>
              <span className={cn('text-body-sm', dt.secondary)}>{currency}</span>
            </span>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

/** Produits : vignette + nom du premier article, puce « +N » avec la liste au survol. */
export function OrderProductsCell({
  items,
  count,
  trailing,
}: {
  items: OrderProductItem[]
  /** Nombre total de lignes (peut dépasser `items` sur les anciennes réponses). */
  count: number
  trailing?: ReactNode
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const first = items[0]
  if (!first) return <span className={dt.tertiary}>—</span>
  const extra = Math.max(0, count - 1)
  return (
    <div className="flex min-w-0 max-w-full items-center gap-2">
      <ImageThumb src={first.imageUrl} name={first.name} size={28} />
      <span className="min-w-0 flex-1 leading-4">
        <span className={cn('block text-body-md font-normal', dt.truncate, dt.primary)} title={first.name}>
          {first.name}
        </span>
        {first.qty > 1 || variantSuffix(first.variant) ? (
          <span className={cn('block text-body-xs', dt.truncate, dt.secondary, dt.nums)}>
            {[variantSuffix(first.variant), first.qty > 1 ? `×${first.qty}` : null].filter(Boolean).join(' · ')}
          </span>
        ) : null}
      </span>
      {extra > 0 ? (
        <HoverCard open={open} onOpenChange={setOpen} openDelay={120} closeDelay={80}>
          <HoverCardTrigger asChild>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              aria-expanded={open}
              onClick={(e) => {
                e.stopPropagation()
                setOpen((v) => !v)
              }}
              className={cn(
                'h-5 rounded-full px-1.5 text-body-xs text-content-secondary focus-visible:ring-offset-0 dark:text-content-secondary',
                dt.nums,
              )}
            >
              {t('ordersUi.list.moreItems', { count: extra })}
            </Button>
          </HoverCardTrigger>
          <HoverCardContent align="start" className="w-72 p-2" onClick={(e) => e.stopPropagation()}>
            <p className={cn('px-1 pb-1.5 text-body-xs uppercase', dt.secondary)}>
              {t('ordersUi.list.itemsTitle', { count })}
            </p>
            <ul className="flex flex-col gap-1.5">
              {items.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center gap-2.5 rounded-md px-1 py-0.5">
                  <ImageThumb src={p.imageUrl} name={p.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-body-md', dt.truncate, dt.primary)}>{p.name}</span>
                    {variantSuffix(p.variant) ? (
                      <span className={cn('block text-body-xs', dt.truncate, dt.secondary)}>{variantSuffix(p.variant)}</span>
                    ) : null}
                  </span>
                  <span className={cn('shrink-0 text-body-sm font-semibold', dt.nums, dt.primary)}>×{p.qty}</span>
                </li>
              ))}
              {count > items.length ? (
                <li className={cn('px-1 text-body-xs', dt.tertiary)}>
                  {t('ordersUi.list.moreItems', { count: count - items.length })}
                </li>
              ) : null}
            </ul>
          </HoverCardContent>
        </HoverCard>
      ) : null}
      {trailing}
    </div>
  )
}

/**
 * Montant à encaisser : un seul nombre aligné à droite (« 39,920 TND »). Pas de pastille « COD » sur chaque ligne :
 * seule l’exception (déjà payée) est signalée.
 */
export function OrderTotalCell({
  amount,
  currency,
  zero,
  cod,
  dead,
  original,
}: {
  amount: string
  currency?: string
  zero?: boolean
  cod: boolean
  /** Cancelled / refused before shipping: show a muted dash; original stays on hover. */
  dead?: boolean
  original?: string
}) {
  const { t } = useI18n()
  if (dead) {
    const tip = original || [amount, currency].filter(Boolean).join(' ')
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={cn('inline-flex flex-col items-end', dt.nums, dt.nowrap)}>
            <span className={cn('text-body-md font-normal tabular-nums leading-5', dt.tertiary)}>
              {t('ordersUi.deadTotal')}
            </span>
          </div>
        </TooltipTrigger>
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
    )
  }
  return (
    <div className={cn('inline-flex flex-col items-end', dt.nums, dt.nowrap)}>
      <span className={cn('inline-flex items-baseline gap-1 leading-5', zero ? dt.tertiary : dt.primary)}>
        <span className="text-body-md font-normal tabular-nums">{amount}</span>
        {currency ? <span className={cn('text-body-sm font-normal', dt.secondary)}>{currency}</span> : null}
      </span>
      {cod ? null : (
        <span
          title={t('ordersUi.list.paidTitle')}
          className="rounded bg-success-soft px-1 text-body-xs text-success-strong"
        >
          {t('ordersUi.list.paid')}
        </span>
      )}
    </div>
  )
}

/** Âge dans l’étape : « il y a 22 h », orange puis rouge quand le SLA de l’étape est dépassé. */
export type OrderAgeTone = 'ok' | 'warn' | 'late'

const AGE_TONE: Record<OrderAgeTone, string> = {
  ok: '',
  warn: 'font-medium text-warning-strong',
  late: 'font-medium text-critical-strong',
}

export function OrderAgeCell({ label, tone, title }: { label: string; tone: OrderAgeTone; title?: string }) {
  return (
    <span title={title} className={cn('text-heading-md', dt.nowrap, dt.nums, tone === 'ok' ? dt.secondary : AGE_TONE[tone])}>
      {label}
    </span>
  )
}

/** Numéro de suivi du livreur, en police monospace, ou un tiret tant que le colis n’est pas envoyé. */
export function OrderTrackingCell({ value }: { value?: string | null }) {
  if (!value) return <span className={cn('text-body-md', dt.tertiary)}>—</span>
  return (
    <span className={cn('font-mono text-body-xs', dt.secondary, dt.truncate)} title={value}>
      {value}
    </span>
  )
}

export type OrderFlagTone = 'amber' | 'red' | 'violet' | 'blue' | 'neutral' | 'green'

export type OrderFlag = {
  id: string
  icon: LucideIcon
  tone: OrderFlagTone
  label: string
  /** Text pill (icon + label) instead of an icon-only chip — for state badges like « Imprimée ». */
  showLabel?: boolean
  /** Short wording of the text pill (the full `label` stays in the tooltip). */
  short?: string
  /** Contour seul (ex. « Pas appelé »). */
  ghost?: boolean
}

const FLAG_PILL_TONE: Record<OrderFlagTone, 'green' | 'amber' | 'red' | 'blue' | 'neutral' | 'violet'> = {
  green: 'green',
  amber: 'amber',
  red: 'red',
  violet: 'violet',
  blue: 'blue',
  neutral: 'neutral',
}

/** Puce d’alerte : pastille 20px (StatusPill), détail dans l’infobulle. */
export function OrderFlagChip({ flag }: { flag: OrderFlag }) {
  const Icon = flag.icon
  const text = flag.short ?? flag.label
  const tone = FLAG_PILL_TONE[flag.tone]
  const pill = (
    <StatusPill
      label={text}
      tone={tone}
      icon={<Icon className="size-3.5" strokeWidth={2} />}
      className={cn(
        'max-w-[10.5rem]',
        flag.ghost && 'border-surface-border bg-transparent text-muted-foreground shadow-[inset_0_0_0_1px] shadow-surface-border',
      )}
    />
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" aria-label={flag.label} tabIndex={0} className="inline-flex shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          {pill}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{flag.label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Alertes: measure the cell width — show up to 2 badges when they fit; otherwise 1 + « +N ».
 * Never clip (« En retard » + « Pas appelé » must not overflow the column).
 */
export function OrderFlagsCell({ flags, max = 2 }: { flags: OrderFlag[]; max?: number }) {
  const hostRef = useRef<HTMLSpanElement>(null)
  const measureRef = useRef<HTMLSpanElement>(null)
  const [fit, setFit] = useState(Math.min(max, flags.length || 1))
  // State badges (« Imprimée ») come first so they are never pushed into the « +N » overflow.
  const ordered = [...flags.filter((f) => f.showLabel), ...flags.filter((f) => !f.showLabel)]

  // Re-observe only when the badges change, not on every render of the row.
  const flagsKey = ordered.map((f) => `${f.id}:${f.label}`).join('|')

  useLayoutEffect(() => {
    if (!flagsKey) return
    const measure = () => {
      const host = hostRef.current
      const row = measureRef.current
      if (!host || !row) return
      const avail = host.clientWidth
      if (avail <= 0) return
      const chips = [...row.querySelectorAll<HTMLElement>('[data-flag-measure]')]
      if (!chips.length) return
      const gap = 4
      const plusW = 28
      const w0 = chips[0]?.getBoundingClientRect().width ?? 0
      const w1 = chips[1]?.getBoundingClientRect().width ?? 0
      let next = 1
      if (ordered.length === 1) {
        next = 1
      } else if (w0 + gap + w1 <= avail + 0.5) {
        // Two fit — show at most `max`, then +N for the rest.
        next = Math.min(max, ordered.length)
        if (ordered.length > max) {
          // Ensure +N still fits beside the two badges.
          if (w0 + gap + w1 + gap + plusW > avail + 0.5) next = 1
        }
      } else {
        // Two don't fit → 1 + +N (never clip).
        next = 1
      }
      setFit((prev) => (prev === next ? prev : next))
    }
    const host = hostRef.current
    if (!host) return
    // The observer reports once after layout (before paint): no forced layout per row.
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    return () => ro.disconnect()
  }, [flagsKey, ordered.length, max])

  if (!flags.length) return <span className={cn('text-body-sm', dt.tertiary)}>—</span>
  const visible = ordered.slice(0, fit)
  const hidden = ordered.slice(fit)
  return (
    <span ref={hostRef} className="relative flex w-full min-w-0 flex-nowrap items-center gap-1 overflow-hidden whitespace-nowrap">
      {/* Offscreen measure of every badge at full width. */}
      <span
        ref={measureRef}
        aria-hidden
        className="pointer-events-none absolute flex h-0 overflow-hidden opacity-0"
      >
        {ordered.map((flag) => (
          <span key={flag.id} data-flag-measure className="inline-flex shrink-0">
            <OrderFlagChip flag={flag} />
          </span>
        ))}
      </span>
      {visible.map((flag) => (
        <OrderFlagChip key={flag.id} flag={flag} />
      ))}
      {hidden.length ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className={cn('shrink-0 text-body-xs outline-none', dt.secondary, dt.nums)}>
              +{hidden.length}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{hidden.map((f) => f.label).join(' · ')}</TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )
}

/** Barre d’actions rapides, affichée au survol de la ligne à gauche du menu « … ». */
export function RowQuickActions({
  actions,
  onRun,
}: {
  actions: OrderAction[]
  onRun: (action: OrderAction) => void
}) {
  if (!actions.length) return null
  return (
    <span
      className={cn(
        'pointer-events-none absolute end-full top-1/2 z-[3] me-1 flex -translate-y-1/2 translate-x-1 items-center gap-0.5 rounded-lg border border-surface-border bg-surface-3 p-0.5 opacity-0 shadow-pop transition-[opacity,transform] duration-[140ms] ease-out rtl:-translate-x-1',
        'group-hover:pointer-events-auto group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-x-0 group-focus-within:opacity-100',
      )}
    >
      {actions.map((action) => {
        const Icon = ORDER_ACTION_ICON[action.icon]
        return (
          <Tooltip key={action.id}>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={action.label}
                onClick={(e) => {
                  e.stopPropagation()
                  onRun(action)
                }}
                className={cn(
                  'rounded-md focus-visible:ring-offset-0',
                  action.primary
                    ? 'text-success-strong hover:bg-success-soft hover:text-success-strong'
                    : 'text-content-secondary',
                )}
              >
                <Icon className="size-4" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{action.label}</TooltipContent>
          </Tooltip>
        )
      })}
    </span>
  )
}

/** Cellules de chargement : une barre fine par cellule, largeurs variées (40–80 %). */
export function OrderSkeletonCell({ columnId, index }: { columnId: string; index: number }) {
  const bar = (offset: number, className?: string) => (
    <SkeletonBar width={skeletonBarWidth(index, offset)} className={className} />
  )
  switch (columnId) {
    case 'select':
      return <span className="skeleton-bar mx-auto block size-3.5 rounded-[4px]" aria-hidden />
    case 'total':
      return bar(1, 'ms-auto max-w-[64px]')
    case 'status':
      return <SkeletonBar width={72 + (index % 3) * 12} />
    case 'flags':
      return <SkeletonBar width={56 + (index % 2) * 20} />
    case 'age':
      return <SkeletonBar width={48} />
    case 'actions':
      return null
    default:
      return bar(columnId.length)
  }
}
