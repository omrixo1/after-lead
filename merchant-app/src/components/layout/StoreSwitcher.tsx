import { Check, ChevronDown, Lock, Store } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

type StoreMark = { logo?: string | null; color?: string | null; size?: string }

/** Store logo, else a colour dot (store colour), else a neutral icon. */
function StoreMarkIcon({ logo, color, size = 'size-3.5' }: StoreMark) {
  if (logo) return <img src={logo} alt="" className={cn(size, 'shrink-0 rounded-sm object-cover')} />
  if (color) {
    return <span aria-hidden className={cn(size, 'shrink-0 rounded-full')} style={{ backgroundColor: color }} />
  }
  return <Store className={cn(size, 'shrink-0 text-neutral-500')} />
}

/**
 * Top-bar store switcher: « Toutes les boutiques » or one store the member may use.
 * Hidden with a single store in the workspace; a store-restricted member with one store sees a locked badge.
 */
export function StoreSwitcher({ className }: { className?: string }) {
  const { t } = useI18n()
  const { boutiqueId, boutique, boutiques, showSwitcher, showLockedBadge, select, loading } = useStoreScope()
  if (loading) return null

  if (showLockedBadge && boutique) {
    return (
      <span
        className={cn(
          'inline-flex h-8 max-w-64 items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 text-sm dark:bg-white/10',
          className,
        )}
        title={t('brandFilter.locked', { name: boutique.name })}
      >
        <StoreMarkIcon logo={boutique.logo} color={boutique.color} />
        <span className="truncate">{boutique.name}</span>
        <Lock className="size-3 shrink-0 text-neutral-400" aria-hidden />
      </span>
    )
  }
  if (!showSwitcher) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('brandFilter.label')}
          className={cn('h-8 max-w-64 gap-1.5 rounded-lg px-2.5 text-sm', className)}
        >
          {boutique ? (
            <>
              <StoreMarkIcon logo={boutique.logo} color={boutique.color} />
              <span className="truncate">{boutique.name}</span>
            </>
          ) : (
            <>
              <Store className="size-3.5 shrink-0 text-neutral-500" />
              <span className="truncate">{t('brandFilter.all')}</span>
            </>
          )}
          <ChevronDown className="size-3.5 shrink-0 text-neutral-400" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-neutral-500">
          {t('brandFilter.label')}
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => select(null)} className="gap-2">
          {!boutiqueId ? <Check className="size-3.5" /> : <span className="size-3.5" aria-hidden />}
          <span className="min-w-0 flex-1 truncate">{t('brandFilter.all')}</span>
        </DropdownMenuItem>
        {boutiques.map((b) => (
          <DropdownMenuItem key={b.id} onSelect={() => select(b.id)} className="gap-2">
            {b.id === boutiqueId ? <Check className="size-3.5" /> : <span className="size-3.5" aria-hidden />}
            <StoreMarkIcon logo={b.logo} color={b.color} size="size-4" />
            <span className="min-w-0 flex-1 truncate">{b.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs text-neutral-500">{t('brandFilter.sharedHint')}</p>
      </DropdownMenuContent>
    </DropdownMenu>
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

/** Compact store badge (logo / colour dot + name) for table lines. */
export function StoreBadge({
  boutique,
  className,
}: {
  boutique: { name: string; logo?: string | null; color?: string | null } | null | undefined
  className?: string
}) {
  if (!boutique) return <span className="text-neutral-400">—</span>
  return (
    <span className={cn('inline-flex max-w-40 items-center gap-1.5 text-[12px]', className)}>
      <StoreMarkIcon logo={boutique.logo} color={boutique.color} size="size-3" />
      <span className="truncate">{boutique.name}</span>
    </span>
  )
}
