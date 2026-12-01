import { Check } from 'lucide-react'

import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { useI18n } from '@/lib/i18n'
import { livreurName, livreurUncovered } from '@/lib/livreur'
import type { CarrierAccount } from '@/lib/shipping-api'
import { governorateLabel } from '@afterlead/shared'
import { cn } from '@/lib/utils'

type Props = {
  options: CarrierAccount[]
  selectedId: string | null
  onSelect: (id: string) => void
  /** Gouvernorats of the orders the change applies to: a livreur that delivers none of them is disabled, with the reason. */
  governorates?: Array<string | null | undefined>
}

/** The reason a livreur cannot take these orders (null = it can). */
export function livreurDisabledGov(option: CarrierAccount, governorates: Array<string | null | undefined>): string | null {
  const known = governorates.filter((g): g is string => Boolean(g))
  if (known.length === 0) return null
  const uncovered = known.map((g) => livreurUncovered(option, g))
  return uncovered.every(Boolean) ? (uncovered[0] ?? null) : null
}

/** Livreurs as a pick list: logo, name, « Par défaut » tag; disabled with the reason when the zone is not delivered. */
export function LivreurOptionList({ options, selectedId, onSelect, governorates = [] }: Props) {
  const { t, locale } = useI18n()
  return (
    <ul role="listbox" aria-label={t('livreur.col')} className="space-y-1">
      {options.map((o) => {
        const blockedGov = livreurDisabledGov(o, governorates)
        const selected = selectedId === o.id
        return (
          <li key={o.id}>
            <button
              type="button"
              role="option"
              aria-selected={selected}
              disabled={Boolean(blockedGov)}
              onClick={() => onSelect(o.id)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-start transition-colors',
                selected
                  ? 'border-primary bg-orange-50 dark:border-primary dark:bg-primary/15'
                  : 'border-transparent hover:bg-neutral-50 dark:hover:bg-neutral-800/60',
                blockedGov && 'cursor-not-allowed opacity-50 hover:bg-transparent dark:hover:bg-transparent',
              )}
            >
              <LivreurLogo carrierKey={o.carrierKey} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                    {livreurName(o, t)}
                  </span>
                  {o.isDefault ? (
                    <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-px text-[10.5px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                      {t('livreur.badge.default')}
                    </span>
                  ) : null}
                </span>
                {blockedGov ? (
                  <span className="block truncate text-[11.5px] text-red-600 dark:text-red-300">
                    {t('livreur.notCovered', { gov: governorateLabel(blockedGov, locale) })}
                  </span>
                ) : o.testMode ? (
                  <span className="block truncate text-[11.5px] text-neutral-500">{t('scanDispatch.testMode')}</span>
                ) : null}
              </span>
              {selected ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
