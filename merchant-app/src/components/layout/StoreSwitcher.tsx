import { usableLogoUrl } from '@afterlead/shared'
import { Check, ChevronDown, Lock, Store } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { LogoImg } from '@/components/layout/logo-mark'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip as UiTooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { isOpsCompanyWidePath, OPEN_STORE_SWITCHER_EVENT, useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

type StoreMark = {
  name?: string
  logo?: string | null
  color?: string | null
  size?: string
}

function storeInitial(name?: string) {
  const n = (name ?? '').trim()
  return n ? n.slice(0, 1).toUpperCase() : '?'
}

/** Store logo, else colour+initial, else neutral icon. */
export function StoreMarkIcon({ name, logo, color, size = 'size-3.5' }: StoreMark) {
  const fallback = color ? (
    <span
      aria-hidden
      className={cn(
        size,
        'inline-flex shrink-0 items-center justify-center rounded-sm text-body-xs text-white',
      )}
      style={{ backgroundColor: color }}
    >
      {storeInitial(name)}
    </span>
  ) : (
    <span
      aria-hidden
      className={cn(
        size,
        'inline-flex shrink-0 items-center justify-center rounded-sm bg-neutral-200 text-body-xs text-neutral-700 dark:bg-white/10 dark:text-neutral-200',
      )}
    >
      {name ? storeInitial(name) : <Store className="size-3 text-neutral-500" />}
    </span>
  )
  if (!usableLogoUrl(logo) && !name && !color) {
    return <Store className={cn(size, 'shrink-0 text-neutral-500')} />
  }
  return (
    <LogoImg
      src={logo}
      className={cn(size, 'shrink-0 rounded-sm object-cover')}
      fallback={fallback}
    />
  )
}

type SwitcherVariant = 'sidebar' | 'topbar' | 'menu'

/**
 * Shop selector: « Toutes les boutiques » (if allowed) + each accessible shop.
 * One shop → name only. Restricted member → no « Toutes ».
 */
export function StoreSwitcher({
  className,
  variant = 'topbar',
  compact = false,
}: {
  className?: string
  variant?: SwitcherVariant
  /** Icon-only (collapsed sidebar rail). */
  compact?: boolean
}) {
  const { t } = useI18n()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const opsLocked = isOpsCompanyWidePath(pathname)
  const {
    boutiqueId,
    boutique,
    boutiques,
    showSwitcher,
    showSingleLabel,
    allowAllOption,
    select,
    loading,
  } = useStoreScope()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!showSwitcher || opsLocked) return
    function onOpen() {
      setOpen(true)
    }
    window.addEventListener(OPEN_STORE_SWITCHER_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_STORE_SWITCHER_EVENT, onOpen)
  }, [showSwitcher, opsLocked])

  if (loading) return null
  if (boutiques.length === 0) return null

  const label = boutique ? boutique.name : t('brandFilter.all')
  const isSidebar = variant === 'sidebar'
  const isMenu = variant === 'menu'

  const single = (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5',
        isSidebar
          ? compact
            ? 'size-10 justify-center rounded-[10px] bg-white/[0.04] text-neutral-200 ring-1 ring-white/10'
            : 'h-9 w-full rounded-[8px] bg-white/[0.04] px-2 text-body-md text-neutral-200 ring-1 ring-white/10'
          : isMenu
            ? 'w-full gap-2 px-0 text-body-md'
            : 'h-8 max-w-64 rounded-lg bg-neutral-100 px-2.5 text-sm dark:bg-white/10',
        opsLocked && 'cursor-not-allowed opacity-50',
        className,
      )}
      title={opsLocked ? t('brandFilter.opsLocked') : t('brandFilter.locked', { name: label })}
    >
      <StoreMarkIcon name={boutique?.name} logo={boutique?.logo} color={boutique?.color} size={isSidebar ? 'size-5' : 'size-3.5'} />
      {compact ? null : (
        <>
          <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
          {showSingleLabel || opsLocked ? <Lock className="size-3 shrink-0 opacity-50" aria-hidden /> : null}
        </>
      )}
    </span>
  )

  if (opsLocked) {
    return (
      <UiTooltip>
        <TooltipTrigger asChild>{single}</TooltipTrigger>
        <TooltipContent side="bottom">{t('brandFilter.opsLocked')}</TooltipContent>
      </UiTooltip>
    )
  }

  if (!showSwitcher) return single

  const triggerClass = cn(
    isSidebar
      ? compact
        ? 'size-10 justify-center rounded-[10px] bg-white/[0.04] p-0 text-neutral-100 ring-1 ring-white/10 hover:bg-white/[0.07]'
        : 'h-9 w-full justify-start gap-1.5 rounded-[8px] bg-white/[0.04] px-2 text-body-md font-[550] text-neutral-100 ring-1 ring-white/10 hover:bg-white/[0.07] hover:text-white'
      : isMenu
        ? 'h-8 w-full justify-start gap-2 rounded-md px-2 text-body-md font-[550]'
        : 'h-8 max-w-64 gap-1.5 rounded-lg px-2.5 text-sm',
    className,
  )

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          id={isSidebar ? 'store-switcher-trigger' : undefined}
          variant={isSidebar || isMenu ? 'ghost' : 'secondary'}
          size="sm"
          aria-label={t('brandFilter.label')}
          className={triggerClass}
        >
          {boutique ? (
            <>
              <StoreMarkIcon
                name={boutique.name}
                logo={boutique.logo}
                color={boutique.color}
                size={isSidebar ? 'size-5' : 'size-3.5'}
              />
              {compact ? null : <span className="min-w-0 flex-1 truncate text-start">{boutique.name}</span>}
            </>
          ) : (
            <>
              <StoreMarkIcon
                name={user?.tenantName ?? t('brandFilter.all')}
                logo={user?.tenantLogo ?? null}
                size={isSidebar ? 'size-5' : 'size-3.5'}
              />
              {compact ? null : <span className="min-w-0 flex-1 truncate text-start">{t('brandFilter.all')}</span>}
            </>
          )}
          {compact ? null : <ChevronDown className="size-3.5 shrink-0 opacity-60" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={cn('w-64', isSidebar && 'border-white/10 bg-[#1c1c1c] text-neutral-100')}
        side={isSidebar ? 'bottom' : undefined}
      >
        <DropdownMenuLabel className="text-xs font-normal text-neutral-500">
          {t('brandFilter.label')}
        </DropdownMenuLabel>
        {allowAllOption ? (
          <DropdownMenuItem onSelect={() => select(null)} className="gap-2">
            {!boutiqueId ? <Check className="size-3.5" /> : <span className="size-3.5" aria-hidden />}
            <StoreMarkIcon
              name={user?.tenantName ?? t('brandFilter.all')}
              logo={user?.tenantLogo ?? null}
              size="size-4"
            />
            <span className="min-w-0 flex-1 truncate">{t('brandFilter.all')}</span>
          </DropdownMenuItem>
        ) : null}
        {boutiques.map((b) => (
          <DropdownMenuItem key={b.id} onSelect={() => select(b.id)} className="gap-2">
            {b.id === boutiqueId ? <Check className="size-3.5" /> : <span className="size-3.5" aria-hidden />}
            <StoreMarkIcon name={b.name} logo={b.logo} color={b.color} size="size-4" />
            <span className="min-w-0 flex-1 truncate">{b.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs text-neutral-500">{t('brandFilter.sharedHint')}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Thin coloured cue in the topbar when a single shop is active. */
export function StoreActiveCue({ className }: { className?: string }) {
  const { t } = useI18n()
  const { boutique, boutiqueId } = useStoreScope()
  if (!boutiqueId || !boutique) return null
  const color = boutique.color || 'var(--brand-orange)'
  return (
    <span
      className={cn(
        'inline-flex h-6 max-w-48 items-center gap-1.5 rounded-full border px-2 text-body-xs',
        className,
      )}
      style={{ borderColor: color, color }}
      title={t('brandFilter.chip', { name: boutique.name })}
    >
      <StoreMarkIcon name={boutique.name} logo={boutique.logo} color={boutique.color} size="size-3" />
      <span className="truncate">{boutique.name}</span>
    </span>
  )
}

/** Small « Partagé · tout l’espace » pill for pages whose data is not split by store (stock, products, teams…). */
export function SharedScopeHint({ className }: { className?: string }) {
  const { t } = useI18n()
  const { boutiques } = useStoreScope()
  if (boutiques.length < 2) return null
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
        className,
      )}
      title={t('brandFilter.sharedHint')}
    >
      {t('brandFilter.shared')}
    </span>
  )
}

/** Compact store badge (logo / colour+initial + name) for table lines. */
export function StoreBadge({
  boutique,
  className,
}: {
  boutique: { name: string; logo?: string | null; color?: string | null } | null | undefined
  className?: string
}) {
  if (!boutique) return <span className="text-neutral-400">—</span>
  return (
    <span className={cn('inline-flex max-w-40 items-center gap-1.5 text-body-sm', className)}>
      <StoreMarkIcon name={boutique.name} logo={boutique.logo} color={boutique.color} size="size-3" />
      <span className="truncate">{boutique.name}</span>
    </span>
  )
}
