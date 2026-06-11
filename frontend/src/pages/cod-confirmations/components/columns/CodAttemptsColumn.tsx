import { ChevronDown } from 'lucide-react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { CodAppSettings } from '@/lib/app-settings-api'
import type { CodOrderConfirmation } from '@/lib/shopify-api'
import {
  dtf,
  mergeCodActivityNewestFirst,
  parseCodCallHistory,
  statusLabelFromHistorySlug,
} from '@/pages/cod-confirmations/lib/cod-labels'
import { labelForDisqualReasonSlug } from '@/pages/cod-confirmations/lib/cod-settings-ui'
import { cn } from '@/lib/utils'

export type CodAttemptsColumnProps = {
  conf: CodOrderConfirmation | undefined
  codSettings: CodAppSettings | null
}

export function CodAttemptsColumn({ conf, codSettings }: CodAttemptsColumnProps) {
  const n = conf?.callAttempts ?? 0
  const maxAttempts = codSettings?.codMaxCallAttempts ?? 0
  const callHist = parseCodCallHistory(conf?.callHistory)
  const mergedActivity = mergeCodActivityNewestFirst(conf ?? undefined)
  const legacyExtra = Math.max(0, n - callHist.length)
  const showCapBanner = maxAttempts > 0 && n >= maxAttempts
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            '-m-0.5 inline-flex min-h-7 w-full min-w-0 items-center justify-end gap-0.5 rounded-md px-1 py-0.5 text-right text-[11px] tabular-nums text-muted-foreground outline-none',
            'underline decoration-dotted decoration-muted-foreground/70 underline-offset-2',
            'hover:bg-muted/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
          )}
          aria-label={`${n} tentative(s) — ouvrir l’historique des actions COD`}
        >
          {n}
          <ChevronDown className="size-3 shrink-0 opacity-45" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        className="max-h-[min(252px,55vh)] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto p-3 text-xs"
      >
        {showCapBanner ? (
          <div className="mb-3 rounded-lg border border-amber-200/90 bg-amber-50/95 px-2.5 py-2 text-[11px] leading-snug text-amber-950 dark:border-amber-900/45 dark:bg-amber-950/35 dark:text-amber-100">
            <p className="font-semibold text-foreground dark:text-amber-50">
              Plafond de tentatives atteint ({maxAttempts})
            </p>
            {conf?.disqualifiedReasonSlug ? (
              <p className="mt-1 text-muted-foreground dark:text-amber-200/90">
                Motif enregistré :{' '}
                <span className="font-medium text-foreground dark:text-amber-50">
                  {labelForDisqualReasonSlug(
                    conf.disqualifiedReasonSlug,
                    codSettings?.codDisqualReasonItems,
                  )}
                </span>
              </p>
            ) : (
              <p className="mt-1 text-muted-foreground dark:text-amber-200/90">
                Le nombre maximal de passages «&nbsp;Appelé&nbsp;» défini par l’administrateur est atteint ;
                la fiche peut passer en annulée automatiquement.
              </p>
            )}
          </div>
        ) : null}
        {mergedActivity.length > 0 ? (
          <ul className="list-none space-y-2.5 text-left">
            {mergedActivity.map((row, i) => (
              <li
                key={`${row.kind}-${row.at}-${i}`}
                className="border-b border-border/70 pb-2.5 text-[11px] leading-snug last:border-0 last:pb-0"
              >
                {row.kind === 'status' ? (
                  <>
                    <p className="font-semibold text-foreground">
                      {statusLabelFromHistorySlug(row.status)}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      <span className="font-medium text-foreground/90">{row.byName}</span>
                      <span className="tabular-nums"> · {dtf.format(new Date(row.at))}</span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-foreground">Tentative d’appel (compteur)</p>
                    <p className="mt-0.5 text-muted-foreground">
                      <span className="font-medium text-foreground/90">{row.byName}</span>
                      <span className="tabular-nums"> · {dtf.format(new Date(row.at))}</span>
                    </p>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : n === 0 ? (
          <p className="text-[11px] text-muted-foreground">Aucune action enregistrée.</p>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Détail indisponible — données antérieures à l’historique détaillé.
          </p>
        )}
        {legacyExtra > 0 ? (
          <p className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
            {legacyExtra} tentative(s) antérieure(s) sans détail dans l’historique.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
