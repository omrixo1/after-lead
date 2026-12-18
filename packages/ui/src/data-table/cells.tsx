import { Copy, Package } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'

import { cn } from '../cn'
import { StatusPill } from '../components/status-pill'
import { initialsOf, softTone, type SoftTone } from '../theme/tokens'

import { dt, type StatusTone } from './tokens'

export function CellPrimarySecondary({
  primary,
  secondary,
  secondaryTitle,
  accessory,
  primarySize = 'md',
}: {
  primary: string
  secondary: ReactNode
  secondaryTitle?: string
  accessory?: ReactNode
  primarySize?: 'md' | 'sm'
}) {
  return (
    <div className="min-w-0">
      <div
        title={primary}
        className={cn(
          dt.truncate,
          'leading-5 font-medium',
          primarySize === 'sm' ? 'text-body-md' : 'text-body-md',
          dt.primary,
        )}
      >
        {primary}
      </div>
      <div className={cn('flex min-w-0 items-center gap-1 text-body-sm font-normal', dt.secondary, dt.nums)}>
        <span className={cn('min-w-0 font-mono', dt.truncate)} title={secondaryTitle}>
          {secondary}
        </span>
        {accessory}
      </div>
    </div>
  )
}

/** Alias canonique MoneyCell. */
export function CellAmount({
  value,
  currency,
  zero = false,
  detail,
}: {
  value: string
  currency?: string
  zero?: boolean
  detail?: ReactNode
}) {
  return (
    <div className={cn('text-end', dt.nums, dt.nowrap)}>
      <div className={cn('inline-flex items-baseline gap-0.5 leading-5', zero ? dt.tertiary : dt.primary)}>
        <span className={zero ? 'text-body-md font-normal' : 'text-body-md'}>{value}</span>
        {currency ? (
          <span className={cn('text-body-xs font-normal', zero ? dt.tertiary : dt.secondary)}>{currency}</span>
        ) : null}
      </div>
      {detail ? <div className={cn('text-body-sm font-normal', dt.secondary)}>{detail}</div> : null}
    </div>
  )
}

export const MoneyCell = CellAmount

export function CellStatus({
  label,
  tone,
  options,
  value,
  onChange,
  icon,
  progress,
}: {
  label: string
  tone: StatusTone
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  icon?: 'check'
  progress?: 'incomplete' | 'partial' | 'complete' | null
}) {
  const soft = softTone[tone as SoftTone]
  return (
    <label className="group/trigger relative inline-flex w-fit max-w-full cursor-pointer">
      <StatusPill
        label={label}
        tone={tone as SoftTone}
        icon={icon}
        progress={progress}
        className={cn(
          'pointer-events-none transition-colors duration-[120ms]',
          soft.hover.replace(/^hover:/, 'group-hover/trigger:'),
          soft.active.replace(/^active:/, 'group-active/trigger:'),
        )}
      />
      <select
        aria-label={label}
        className="absolute inset-0 cursor-pointer opacity-0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function CellDate({ label, title, urgent = false }: { label: string; title: string; urgent?: boolean }) {
  return (
    <span
      title={title}
      className={cn('inline-flex items-center gap-1.5 text-body-md font-normal', dt.secondary, dt.nums, dt.nowrap)}
    >
      {urgent ? <span className="size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden /> : null}
      {label}
    </span>
  )
}

export const DateCell = CellDate

export function EntityCell({
  name,
  secondary,
  flags,
  onClick,
  className,
}: {
  name: string
  secondary?: ReactNode
  /** @deprecated Avatars retirés — props ignorées pour compat. */
  imageUrl?: string | null
  ring?: boolean
  ringTitle?: string
  flags?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const body = (
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-center gap-1">
        <span className={cn('min-w-0 text-heading-md', dt.truncate, dt.primary)} title={name}>
          {name}
        </span>
        {flags ? <span className="inline-flex shrink-0 items-center gap-0.5">{flags}</span> : null}
      </span>
      {secondary ? (
        <span className={cn('mt-0.5 flex items-center gap-1 text-body-sm', dt.secondary, dt.nums)}>
          {secondary}
        </span>
      ) : null}
    </span>
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn('flex min-w-0 max-w-full items-center text-start', className)}>
        {body}
      </button>
    )
  }
  return <div className={cn('flex min-w-0 max-w-full items-center', className)}>{body}</div>
}

export function formatPhoneGroups(phone: string) {
  const d = phone.replace(/\D/g, '')
  const local = d.startsWith('216') ? d.slice(3) : d
  if (local.length === 8) return `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`
  return phone.trim() || '—'
}

export function PhoneCell({
  phone,
  copyLabel = 'Copier le téléphone',
}: {
  phone: string
  copyLabel?: string
}) {
  const label = formatPhoneGroups(phone)
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className={cn('text-heading-md text-neutral-600 dark:text-neutral-400', dt.nums, dt.truncate)} title={phone}>
        {label}
      </span>
      <button
        type="button"
        aria-label={copyLabel}
        className="inline-flex size-6 items-center justify-center rounded-md text-neutral-400 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-neutral-200"
        onClick={(e) => {
          e.stopPropagation()
          void navigator.clipboard?.writeText(phone.replace(/\D/g, '') || phone)
        }}
      >
        <Copy className="size-3.5" />
      </button>
    </div>
  )
}

export function LocationCell({
  governorate,
  city,
}: {
  governorate?: string | null
  city?: string | null
}) {
  const gov = governorate && governorate !== '—' ? governorate : '—'
  const cityLabel = city && city !== '—' ? city : null
  return (
    <div className="min-w-0">
      <div className={cn('text-heading-md', dt.truncate, dt.primary)} title={gov}>
        {gov}
      </div>
      {cityLabel ? (
        <div className={cn('text-label-sm', dt.truncate, dt.secondary)} title={cityLabel}>
          {cityLabel}
        </div>
      ) : null}
    </div>
  )
}

export function ImageThumb({
  src,
  name,
  size = 32,
  className,
  style,
  /** Product rows use a neutral package icon; pass `initials` only for people/suppliers. */
  fallback = 'icon',
}: {
  src?: string | null
  name: string
  size?: 28 | 32 | 36
  className?: string
  style?: CSSProperties
  fallback?: 'icon' | 'initials'
}) {
  const dim = size === 28 ? 'size-7' : size === 36 ? 'size-9' : 'size-8'
  const trimmed = src?.trim() || null
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [trimmed])
  const showImg = Boolean(trimmed) && !failed
  return (
    <span
      style={style}
      className={cn(
        // typography-ignore: icon/badge glyph size
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-neutral-200 bg-neutral-100 text-[9px] font-medium text-neutral-500 dark:border-white/10 dark:bg-white/10 dark:text-neutral-300',
        dim,
        className,
      )}
      title={showImg ? undefined : name}
    >
      {showImg ? (
        <img src={trimmed!} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
      ) : fallback === 'initials' ? (
        initialsOf(name).slice(0, 2)
      ) : (
        <Package
          className={size === 28 ? 'size-3.5' : size === 36 ? 'size-4' : 'size-3.5'}
          strokeWidth={1.75}
          aria-hidden
        />
      )}
    </span>
  )
}

export function ProductStack({
  items,
  max = 3,
  extraLabel,
  trailing,
  className,
}: {
  items: Array<{ name: string; imageUrl?: string | null }>
  max?: number
  extraLabel?: ReactNode
  trailing?: ReactNode
  className?: string
}) {
  const visible = items.slice(0, max)
  const first = items[0]
  if (!first) return <span className={dt.tertiary}>—</span>
  return (
    <div className={cn('flex max-w-full items-center gap-2', className)}>
      <span className="inline-flex shrink-0 items-center">
        {visible.map((p, i) => (
          <ImageThumb
            key={`${p.name}-${i}`}
            src={p.imageUrl}
            name={p.name}
            className={cn(i > 0 && '-ms-2')}
            style={{ zIndex: max - i }}
          />
        ))}
      </span>
      <span className={cn('min-w-0 text-heading-md', dt.truncate, dt.primary)} title={first.name}>
        {first.name}
      </span>
      {extraLabel}
      {trailing}
    </div>
  )
}

export function FlagIcons({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex shrink-0 items-center gap-0.5 [&_svg]:size-4', className)}>{children}</span>
}
