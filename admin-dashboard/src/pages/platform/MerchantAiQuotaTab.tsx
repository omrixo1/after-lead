import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { SkeletonForm, usePrompt } from '@afterlead/ui'
import { useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  bulkAiDailyLimit,
  getAiTenantDetail,
  setAiUserDailyOverride,
  unblockAiUserToday,
  updateAiTenant,
  type AiTenantQuotaDetail,
} from '@/lib/admin-ai-api'

export function MerchantAiQuotaTab({ tenantId }: { tenantId: string }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const prompt = usePrompt()
  const qc = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const [bulkDaily, setBulkDaily] = useState('')

  const detailQ = useQuery({
    queryKey: ['platform-ai-tenant-detail', tenantId, token],
    enabled: Boolean(token && tenantId),
    queryFn: () => getAiTenantDetail(token!, tenantId),
  })

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['platform-ai-tenant-detail', tenantId] })
  }

  const monthlyMut = useMutation({
    mutationFn: (monthlyTokenQuota: number | null) =>
      updateAiTenant(token!, tenantId, { monthlyTokenQuota }),
    onSuccess: () => {
      invalidate()
      setErr(null)
    },
    onError: (e: Error) => setErr(e.message),
  })

  const bulkMut = useMutation({
    mutationFn: (n: number) => bulkAiDailyLimit(token!, tenantId, n),
    onSuccess: () => {
      invalidate()
      setBulkDaily('')
      setErr(null)
    },
    onError: (e: Error) => setErr(e.message),
  })

  const userMut = useMutation({
    mutationFn: (args: { userId: string; dailyTokenQuota: number | null }) =>
      setAiUserDailyOverride(token!, tenantId, args.userId, args.dailyTokenQuota),
    onSuccess: () => {
      invalidate()
      setErr(null)
    },
    onError: (e: Error) => setErr(e.message),
  })

  const unblockMut = useMutation({
    mutationFn: (userId: string) => unblockAiUserToday(token!, tenantId, userId),
    onSuccess: () => {
      invalidate()
      setErr(null)
    },
    onError: (e: Error) => setErr(e.message),
  })

  if (detailQ.isLoading) {
    return (
      <SkeletonForm fields={4} />
    )
  }

  const detail = detailQ.data
  if (!detail) {
    return (
      <p className="text-sm text-red-600" role="alert">
        {(detailQ.error as Error)?.message ?? 'Impossible de charger les quotas.'}
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {err ? <p className="text-sm text-red-600">{err}</p> : null}

      <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h3 className="text-sm font-semibold">Espace — {detail.tenant.name}</h3>
        <p className="mt-1 text-[12px] text-neutral-500">
          Plan {detail.tenant.aiPlan} · Reset journalier{' '}
          {new Date(detail.resetAt).toLocaleString('fr-TN-u-hc-h23')} · Jour {detail.dayKey}
        </p>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-neutral-500">Tokens mois</dt>
            <dd className="tabular-nums">
              {detail.monthly.tokensUsed.toLocaleString('fr-TN')} /{' '}
              {detail.monthly.tokensLimit.toLocaleString('fr-TN')}
            </dd>
          </div>
          <div>
            <dt className="text-neutral-500">Messages mois</dt>
            <dd className="tabular-nums">
              {detail.monthly.messagesUsed} / {detail.monthly.messagesLimit}
            </dd>
          </div>
          <div>
            <dt className="text-neutral-500">Override tokens/jour (tenant)</dt>
            <dd className="tabular-nums">
              {detail.override?.dailyTokensPerUser?.toLocaleString('fr-TN') ?? 'Hérite plan'}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={monthlyMut.isPending}
            onClick={() => {
              void prompt({
                title: t('dialog.quotaMonthly'),
                label: t('dialog.quotaMonthly'),
                placeholder: t('dialog.quotaMonthlyHint'),
                defaultValue: String(detail.override?.monthlyTokenQuota ?? ''),
                required: false,
                inputType: 'number',
                confirmLabel: t('common.confirm'),
                cancelLabel: t('common.cancel'),
              }).then((raw) => {
                if (raw === null) return
                monthlyMut.mutate(raw.trim() ? Number(raw) : null)
              })
            }}
          >
            Override mensuel…
          </Button>
        </div>
      </section>

      <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h3 className="text-sm font-semibold">Bulk — limite journalière</h3>
        <p className="mt-1 text-[12px] text-neutral-500">
          Applique la même limite quotidienne à tous les utilisateurs (efface les overrides
          user).
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            type="number"
            min={1000}
            className="h-8 max-w-[160px]"
            placeholder="ex. 50000"
            value={bulkDaily}
            onChange={(e) => setBulkDaily(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            disabled={bulkMut.isPending || !bulkDaily.trim()}
            onClick={() => bulkMut.mutate(Number(bulkDaily))}
            loading={bulkMut.isPending}
          >
            Appliquer à tous
          </Button>
        </div>
      </section>

      <HistoryChart history={detail.history} />

      <section className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
        <div className="border-b px-3 py-2 text-sm font-semibold">
          Utilisateurs — usage aujourd’hui
        </div>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b text-left text-[11px] uppercase text-neutral-500">
              <th className="px-3 py-2">Utilisateur</th>
              <th className="px-3 py-2">Usage</th>
              <th className="px-3 py-2">Limite</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2 text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {detail.users.map((u) => (
              <tr key={u.userId} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <div className="font-medium">{u.fullName || u.email}</div>
                  <div className="text-[12px] text-neutral-500">
                    {u.email} · {u.role}
                  </div>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  <span
                    className={
                      u.alertLevel === 'exceeded'
                        ? 'text-red-600'
                        : u.alertLevel === 'warn'
                          ? 'text-amber-600'
                          : undefined
                    }
                  >
                    {u.dailyPercent} %
                  </span>
                  <div className="text-[11px] text-neutral-500">
                    {u.dailyTokensUsed.toLocaleString('fr-TN')} tokens
                  </div>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {u.dailyTokensLimit.toLocaleString('fr-TN')}
                </td>
                <td className="px-3 py-2 text-[12px] text-neutral-500">{u.dailySource}</td>
                <td className="space-x-1 px-3 py-2 text-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={userMut.isPending}
                    onClick={() => {
                      void prompt({
                        title: t('dialog.quotaDaily'),
                        label: t('dialog.quotaDaily'),
                        placeholder: t('dialog.quotaDailyHint'),
                        defaultValue: u.hasUserOverride ? String(u.dailyTokensLimit) : '',
                        required: false,
                        inputType: 'number',
                        confirmLabel: t('common.confirm'),
                        cancelLabel: t('common.cancel'),
                      }).then((raw) => {
                        if (raw === null) return
                        userMut.mutate({
                          userId: u.userId,
                          dailyTokenQuota: raw.trim() ? Number(raw) : null,
                        })
                      })
                    }}
                  >
                    Override…
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={unblockMut.isPending}
                    onClick={() => unblockMut.mutate(u.userId)}
                  >
                    Débloquer aujourd’hui
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

function HistoryChart({ history }: { history: AiTenantQuotaDetail['history'] }) {
  if (!history.length) {
    return (
      <p className="text-[12px] text-neutral-500">Pas encore d’historique d’usage (30 j).</p>
    )
  }
  const max = Math.max(1, ...history.map((h) => h.tokens))
  return (
    <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <h3 className="text-sm font-semibold">Usage 30 jours</h3>
      <div className="mt-3 flex h-24 items-end gap-0.5">
        {history.map((h) => {
          const pct = Math.max(2, Math.round((h.tokens / max) * 100))
          const key = typeof h.day === 'string' ? h.day : String(h.day)
          return (
            <div
              key={key}
              title={`${key}: ${h.tokens.toLocaleString('fr-TN')} tokens`}
              className="flex-1 rounded-t bg-teal-500/70 dark:bg-teal-400/60"
              style={{ height: `${pct}%` }}
            />
          )
        })}
      </div>
    </section>
  )
}
