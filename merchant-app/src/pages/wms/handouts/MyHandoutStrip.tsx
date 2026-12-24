import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Hand, PackagePlus } from 'lucide-react'
import { Button } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { displayProductTitle } from '@/lib/variant-display'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchMyHandout, type HandoutDetail } from '@/lib/wms-handout-api'

import { HandoutDeclareDialog } from './HandoutDeclareDialog'

/** « Chez toi » on the pack station: the worker's own handout and a shortcut to declare parcels. */
export function MyHandoutStrip() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const [declaring, setDeclaring] = useState(false)
  const q = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'mine') : ['orders', 'handouts', 'mine', 'off'],
    queryFn: () => fetchMyHandout(token!),
    enabled: Boolean(token && scope),
    staleTime: 30_000,
  })
  const h = q.data?.handout
  if (!h) return null
  const parcels = h.batches.filter((b) => b.kind === 'PACK').reduce((n, b) => n + b.parcels, 0)
  const canDeclare = (q.data?.templates.length ?? 0) > 0

  function done(next: HandoutDetail) {
    if (!scope) return
    qc.setQueryData(queryKeys.orders.wmsHandouts(scope, 'mine'), (prev: typeof q.data) =>
      prev ? { ...prev, handout: next } : prev,
    )
    void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
  }

  return (
    <div className="mb-3 flex w-full max-w-2xl flex-wrap items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-950 dark:border-violet-900/50 dark:bg-violet-950/30 dark:text-violet-100">
      <Hand className="size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t('wmsHandout.mine.title')}</p>
        <p className="text-xs opacity-80">
          {t('wmsHandout.mine.held', { n: h.totals.held })} · {t('wmsHandout.mine.parcels', { n: parcels })}
        </p>
        {h.lines.length ? (
          <p className="mt-1 text-xs opacity-80">
            {t('wmsHandout.handed.title')}:{' '}
            {h.lines.map((l) => `${l.taken} × ${l.variant?.title ?? l.variantId}`).join(' · ')}
          </p>
        ) : null}
        {(h.packPlanMixed ?? []).length ? (
          <ul className="mt-1 text-xs opacity-90" data-testid="packer-assemble">
            <li className="font-medium">{t('wmsHandout.assemble.title')}</li>
            {(h.packPlanMixed ?? []).map((m) => (
              <li key={m.templateId}>
                {t('wmsHandout.assemble.line', {
                  n: m.parcels,
                  name: m.name,
                  composition: m.lines.map((l) => `${l.qty} ${displayProductTitle(l.title, null, l.title)}`).join(' + '),
                })}
              </li>
            ))}
          </ul>
        ) : null}
        {!canDeclare && h.totals.held > 0 ? <p className="text-xs opacity-70">{t('wmsHandout.mine.none')}</p> : null}
      </div>
      <Button size="sm" disabled={!canDeclare} onClick={() => setDeclaring(true)}>
        <PackagePlus className="size-4" />
        {t('wmsHandout.mine.declare')}
      </Button>
      <HandoutDeclareDialog open={declaring} handout={h} onClose={() => setDeclaring(false)} onDone={done} />
    </div>
  )
}
