import { useState, type ReactNode } from 'react'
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
import { Skeleton } from '@afterlead/ui'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@afterlead/ui/primitives/hover-card'

import { dt, formatPhoneGroups, ImageThumb } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { whatsappUrl } from '@/lib/confirmation-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { OrderAction, OrderActionIcon } from '@/pages/orders/order-actions'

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
    'size-5 rounded-md text-neutral-400 focus-visible:ring-offset-0 hover:text-neutral-800 dark:hover:text-neutral-100 [&_svg]:size-3'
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

/** Client : nom + n° + canal ; téléphone en dessous avec appel / WhatsApp au survol. */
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
  channel: ReactNode
  phone: string
  onOpen: () => void
  className?: string
}) {
  const { t } = useI18n()
  const tel = phone ? telHref(phone) : null
  return (
    <div className={cn('flex min-w-0 flex-col', className)}>
      <span className="flex min-w-0 items-center gap-1.5">
        <Button
          type="button"
          variant="link"
          onClick={onOpen}
          title={name}
          className={cn(
            'h-auto min-w-0 shrink justify-start rounded-sm border-0 p-0 text-[14px] leading-5 font-semibold focus-visible:ring-offset-0 active:not-aria-[haspopup]:scale-100',
            dt.primary,
          )}
        >
          <span className={dt.truncate}>{name}</span>
        </Button>
        {orderNumber ? (
          <span
            className={cn('inline-flex min-w-8 shrink-[4] items-center gap-1 text-[11px] leading-4', dt.tertiary, dt.nums)}
            title={`#${orderNumber}`}
          >
            {channel}
            <span className={cn('min-w-0 font-mono', dt.truncate)}>#{orderNumber}</span>
          </span>
        ) : null}
      </span>
      {phone ? (
        <span className={cn('flex min-w-0 items-center gap-1 text-[12px] leading-4', dt.secondary, dt.nums)}>
          <span className={dt.truncate} title={phone}>
            {formatPhoneGroups(phone)}
          </span>
          <span className="inline-flex items-center gap-0.5 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-within:opacity-100">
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
      ) : null}
    </div>
  )
}

export type OrderProductItem = { name: string; qty: number; imageUrl?: string; variant?: string; nonPhysical?: boolean }

function variantSuffix(variant?: string) {
  return variant && !/^default(\s*title)?$/i.test(variant.trim()) ? variant : null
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
        <span className={cn('block text-[13px] leading-5', dt.truncate, dt.primary)} title={first.name}>
          {first.name}
        </span>
        {first.qty > 1 || variantSuffix(first.variant) ? (
          <span className={cn('block text-[11px]', dt.truncate, dt.secondary, dt.nums)}>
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
                'h-5 rounded-full px-1.5 text-[11px] text-neutral-600 focus-visible:ring-offset-0 dark:text-neutral-300',
                dt.nums,
              )}
            >
              {t('ordersUi.list.moreItems', { count: extra })}
            </Button>
          </HoverCardTrigger>
          <HoverCardContent align="start" className="w-72 p-2" onClick={(e) => e.stopPropagation()}>
            <p className={cn('px-1 pb-1.5 text-[11px] font-medium tracking-[0.04em] uppercase', dt.secondary)}>
              {t('ordersUi.list.itemsTitle', { count })}
            </p>
            <ul className="flex flex-col gap-1.5">
              {items.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center gap-2.5 rounded-md px-1 py-0.5">
                  <ImageThumb src={p.imageUrl} name={p.name} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-[13px] font-medium', dt.truncate, dt.primary)}>{p.name}</span>
                    {variantSuffix(p.variant) ? (
                      <span className={cn('block text-[11px]', dt.truncate, dt.secondary)}>{variantSuffix(p.variant)}</span>
                    ) : null}
                  </span>
                  <span className={cn('shrink-0 text-[12px] font-semibold', dt.nums, dt.primary)}>×{p.qty}</span>
                </li>
              ))}
              {count > items.length ? (
                <li className={cn('px-1 text-[11px]', dt.tertiary)}>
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
}: {
  amount: string
  currency?: string
  zero?: boolean
  cod: boolean
}) {
  const { t } = useI18n()
  return (
    <div className={cn('flex flex-col items-end gap-0.5', dt.nums, dt.nowrap)}>
      <span className={cn('inline-flex items-baseline gap-1 leading-5', zero ? dt.tertiary : dt.primary)}>
        <span className={cn('text-[14px]', zero ? 'font-normal' : 'font-semibold')}>{amount}</span>
        {currency ? <span className={cn('text-[11px]', dt.secondary)}>{currency}</span> : null}
      </span>
      {cod ? null : (
        <span
          title={t('ordersUi.list.paidTitle')}
          className="rounded bg-emerald-500/10 px-1 text-[10px] leading-4 font-medium tracking-[0.02em] text-emerald-700 dark:text-emerald-300"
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
  warn: 'font-medium text-amber-600 dark:text-amber-400',
  late: 'font-semibold text-red-600 dark:text-red-400',
}

export function OrderAgeCell({ label, tone, title }: { label: string; tone: OrderAgeTone; title?: string }) {
  return (
    <span title={title} className={cn('text-[13px]', dt.nowrap, dt.nums, tone === 'ok' ? dt.secondary : AGE_TONE[tone])}>
      {label}
    </span>
  )
}

/** Numéro de suivi du livreur, en police monospace, ou un tiret tant que le colis n’est pas envoyé. */
export function OrderTrackingCell({ value }: { value?: string | null }) {
  if (!value) return <span className={cn('text-[13px]', dt.tertiary)}>—</span>
  return (
    <span className={cn('font-mono text-[11px]', dt.secondary, dt.truncate)} title={value}>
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
}

const FLAG_TONE: Record<OrderFlagTone, string> = {
  green: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  amber: 'bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  red: 'bg-red-500/10 text-red-700 dark:bg-red-400/15 dark:text-red-300',
  violet: 'bg-violet-500/10 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  blue: 'bg-blue-500/10 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
  neutral: 'bg-neutral-500/10 text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300',
}

/** Puce d’alerte unique : pastille de texte courte (icône + mot), le détail complet dans l’infobulle. */
export function OrderFlagChip({ flag }: { flag: OrderFlag }) {
  const Icon = flag.icon
  const text = flag.short ?? flag.label
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={flag.label}
          tabIndex={0}
          className={cn(
            'inline-flex h-6 min-w-0 max-w-[10.5rem] shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-[11px] font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
            FLAG_TONE[flag.tone],
          )}
        >
          <Icon className="size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
          <span aria-hidden className="min-w-0 truncate">
            {text}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{flag.label}</TooltipContent>
    </Tooltip>
  )
}

/** Alertes de la ligne : au plus `max` pastilles de texte, puis « +N » (liste complète au survol). */
export function OrderFlagsCell({ flags, max = 2 }: { flags: OrderFlag[]; max?: number }) {
  if (!flags.length) return <span className={cn('text-[12px]', dt.tertiary)}>—</span>
  // State badges (« Imprimée ») come first so they are never pushed into the « +N » overflow.
  const ordered = [...flags.filter((f) => f.showLabel), ...flags.filter((f) => !f.showLabel)]
  const visible = ordered.slice(0, max)
  const hidden = ordered.slice(max)
  return (
    <span className="flex min-w-0 flex-nowrap items-center gap-1 whitespace-nowrap">
      {visible.map((flag) => (
        <OrderFlagChip key={flag.id} flag={flag} />
      ))}
      {hidden.length ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className={cn('text-[11px] font-medium outline-none', dt.secondary, dt.nums)}>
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
                    ? 'text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-400/15 dark:hover:text-emerald-200'
                    : 'text-neutral-600 dark:text-neutral-300',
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

/** Cellules de chargement calquées sur la nouvelle mise en page de la liste. */
export function OrderSkeletonCell({ columnId, index }: { columnId: string; index: number }) {
  const w = (base: number) => `${base + ((index * 7) % 5) * 6}%`
  switch (columnId) {
    case 'select':
      return <Skeleton className="mx-auto size-3.5 rounded-[4px]" />
    case 'client':
      return (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Skeleton className="h-3.5" style={{ width: w(38) }} />
            <Skeleton className="h-2.5 w-10" />
          </div>
          <Skeleton className="h-2.5 w-24" />
        </div>
      )
    case 'products':
      return (
        <div className="flex items-center gap-2">
          <Skeleton className="size-7 shrink-0 rounded-[6px]" />
          <Skeleton className="h-3" style={{ width: w(40) }} />
          {index % 3 === 0 ? <Skeleton className="h-5 w-8 rounded-full" /> : null}
        </div>
      )
    case 'total':
      return (
        <div className="flex flex-col items-end gap-1">
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3 w-7 rounded" />
        </div>
      )
    case 'status':
      return <Skeleton className="h-6 w-24 rounded-full" />
    case 'assignedCarrier':
      return <Skeleton className="h-7 w-36 rounded-full" />
    case 'age':
      return <Skeleton className="h-3 w-16" />
    case 'flags':
      return (
        <div className="flex gap-1">
          {Array.from({ length: (index % 3) + 1 }, (_, i) => (
            <Skeleton key={i} className="size-6" />
          ))}
        </div>
      )
    case 'gov':
      return (
        <div className="space-y-1.5">
          <Skeleton className="h-3" style={{ width: w(45) }} />
          <Skeleton className="h-2.5 w-14" />
        </div>
      )
    case 'actions':
      return <Skeleton className="ms-auto size-6" />
    default:
      return <Skeleton className="h-3" style={{ width: w(50) }} />
  }
}
