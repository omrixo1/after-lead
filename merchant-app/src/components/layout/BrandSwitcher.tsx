import { Check, ChevronDown, Store } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { useBrandFilter } from '@/lib/use-brand-filter'
import { cn } from '@/lib/utils'

/** Top-bar marque filter: « Toutes les marques » or one brand. Hidden when only one marque. */
export function BrandSwitcher({ className }: { className?: string }) {
  const { t } = useI18n()
  const { boutiqueId, boutique, boutiques, showSwitcher, select, loading } = useBrandFilter()
  if (loading || !showSwitcher) return null

  const label = boutique ? (
    <>
      {boutique.logo ? (
        <img src={boutique.logo} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" />
      ) : (
        <Store className="size-3.5 shrink-0 text-neutral-500" />
      )}
      <span className="truncate">{boutique.name}</span>
    </>
  ) : (
    <>
      <Store className="size-3.5 shrink-0 text-neutral-500" />
      <span className="truncate">{t('brandFilter.all')}</span>
    </>
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('brandFilter.label')}
          className={cn('h-8 max-w-64 gap-1.5 rounded-lg px-2.5 text-sm', className)}
        >
          {label}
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
            {b.logo ? (
              <img src={b.logo} alt="" className="size-4 shrink-0 rounded-sm object-cover" />
            ) : null}
            <span className="min-w-0 flex-1 truncate">{b.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
