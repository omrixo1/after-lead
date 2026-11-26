import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { Button, Skeleton } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchPackFormats, savePackFormats } from '@/lib/wms-handout-api'
import { bagKindLabel, errText } from '@/pages/wms/handouts/handout-utils'

type VariantRef = { id: string; title: string }

/**
 * Product › « Formats d'emballage »: the bag sizes packers pre-pack for each variant (Unité = ×1, Pack ×2, Pack ×3…).
 * Each size is one pack template, created automatically (defaults ×1, ×2, ×3) and editable here.
 */
export function PackFormatsCard({
  variants,
  singleDefault,
  canManage,
  surfaceClassName,
}: {
  variants: VariantRef[]
  singleDefault: boolean
  canManage: boolean
  surfaceClassName: string
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const ids = variants.map((v) => v.id)
  const key = scope ? queryKeys.orders.wmsHandouts(scope, 'templates', `formats:${ids.join(',')}`) : ['orders', 'formats', 'off']
  const q = useQuery({
    queryKey: key,
    queryFn: () => fetchPackFormats(token!, ids),
    enabled: Boolean(token && scope && ids.length),
    staleTime: 30_000,
  })
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function save(variantId: string, sizes: number[]) {
    if (!token) return
    setBusyId(variantId)
    setError(null)
    try {
      await savePackFormats(token, variantId, sizes)
      setDraft((d) => ({ ...d, [variantId]: '' }))
      await qc.invalidateQueries({ queryKey: key })
    } catch (e) {
      setError(errText(e, t('packFormats.error')))
    } finally {
      setBusyId(null)
    }
  }

  if (!ids.length) return null
  return (
    <div className={cn('rounded-xl border p-3', surfaceClassName)}>
      <h3 className="text-[13px] font-semibold">{t('packFormats.title')}</h3>
      <p className="mt-1 text-[12px] text-neutral-500">{t('packFormats.hint')}</p>
      {q.isLoading ? (
        <div className="mt-3 space-y-2" aria-busy>
          <Skeleton className="h-8 w-full rounded-lg" />
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {variants.map((v) => {
            const formats = (q.data?.items.find((i) => i.variantId === v.id)?.formats ?? []).filter((f) => f.active)
            const sizes = formats.map((f) => f.size)
            const draftSize = Number.parseInt(draft[v.id] ?? '', 10)
            const canAdd = Number.isInteger(draftSize) && draftSize >= 2 && draftSize <= 50 && !sizes.includes(draftSize)
            return (
              <li key={v.id} className="space-y-1.5">
                {!singleDefault ? <p className="text-[12px] font-medium">{v.title}</p> : null}
                <div className="flex flex-wrap items-center gap-1.5">
                  {formats.map((f) => (
                    <span
                      key={f.templateId}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1 text-[12px] dark:bg-white/[0.08]"
                      title={`${f.code} — ${t('packFormats.stock', { free: f.free, reserved: f.reserved })}`}
                    >
                      <span className="font-semibold">{bagKindLabel(t, f.size)}</span>
                      <span className="tabular-nums text-neutral-500">{t('packFormats.stock', { free: f.free, reserved: f.reserved })}</span>
                      {canManage && f.size > 1 ? (
                        <button
                          type="button"
                          aria-label={t('packFormats.remove', { size: f.size })}
                          disabled={busyId === v.id}
                          className="text-neutral-400 hover:text-neutral-700 disabled:opacity-50"
                          onClick={() => void save(v.id, sizes.filter((s) => s !== f.size))}
                        >
                          <X className="size-3.5" />
                        </button>
                      ) : null}
                    </span>
                  ))}
                  {canManage && formats.length === 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === v.id}
                      loading={busyId === v.id}
                      onClick={() => void save(v.id, [1, 2, 3])}
                    >
                      {t('packFormats.createDefaults')}
                    </Button>
                  ) : null}
                  {canManage ? (
                    <span className="inline-flex items-center gap-1">
                      <input
                        inputMode="numeric"
                        aria-label={t('packFormats.sizeLabel')}
                        placeholder={t('packFormats.sizePlaceholder')}
                        value={draft[v.id] ?? ''}
                        onChange={(e) => setDraft((d) => ({ ...d, [v.id]: e.target.value.replace(/\D/g, '').slice(0, 2) }))}
                        className="h-8 w-16 rounded-lg border border-neutral-200 bg-white px-2 text-[12px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!canAdd || busyId === v.id}
                        loading={busyId === v.id}
                        onClick={() => void save(v.id, [...sizes, draftSize])}
                      >
                        <Plus className="size-3.5" />
                        {t('packFormats.add')}
                      </Button>
                    </span>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
    </div>
  )
}
