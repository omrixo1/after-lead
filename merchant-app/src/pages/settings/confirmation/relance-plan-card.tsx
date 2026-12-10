import { cn } from '@/lib/utils'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  normalizeRelancePlan,
  resizeRelanceAttempts,
  type RelanceAction,
  type RelanceAfterLast,
  type RelanceDelayPreset,
  type RelancePlan,
  type RelanceReportsAfter,
  type RelanceWho,
} from '@/lib/relance-plan'
import { sx } from '@/pages/settings/settings-ui'

const DELAYS: RelanceDelayPreset[] = ['15m', '30m', '1h', '2h', '3h', 'tomorrow_open', 'custom']
const WHOS: RelanceWho[] = ['same_agent', 'any_agent', 'supervisor']
/** SMS hidden until a provider is connected (none today). */
const ACTIONS: RelanceAction[] = ['none', 'whatsapp_suggest']
const AFTER_LAST: RelanceAfterLast[] = ['UNREACHABLE', 'CANCELLED', 'KEEP_LOW']
const REPORTS_AFTER: RelanceReportsAfter[] = ['CANCELLED', 'UNREACHABLE']

export function RelancePlanCard({
  plan,
  canManage,
  onChange,
}: {
  plan: RelancePlan
  canManage: boolean
  onChange: (next: RelancePlan) => void
}) {
  const { t } = useI18n()
  const p = normalizeRelancePlan(plan)
  const finaleKey = `settings.relance.previewFinale.${p.afterLast}` as MessageKey

  function patchAttempt(
    attempt: number,
    patch: Partial<RelancePlan['attempts'][number]>,
  ) {
    onChange({
      ...p,
      attempts: p.attempts.map((row) =>
        row.attempt === attempt ? { ...row, ...patch } : row,
      ),
    })
  }

  return (
    <div className="space-y-4">
      <p className="text-body-md text-neutral-500 dark:text-neutral-400">{t('settings.relance.desc')}</p>

      <label className="block max-w-xs">
        <span className="mb-1 block text-label-sm font-medium text-neutral-500">
          {t('settings.relance.maxAttempts')}
        </span>
        <input
          type="number"
          min={1}
          max={10}
          className={cn(sx.control, 'w-full')}
          disabled={!canManage}
          value={p.maxAttempts}
          onChange={(e) =>
            onChange(resizeRelanceAttempts(p, Math.min(10, Math.max(1, Number(e.target.value) || 1))))
          }
        />
      </label>

      <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
        <table className="w-full min-w-[640px] text-body-md">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 text-left text-label-sm text-neutral-500 dark:border-neutral-700 dark:bg-white/[0.03]">
              <th className="px-3 py-2 font-medium">{t('settings.relance.col.afterAttempt')}</th>
              <th className="px-3 py-2 font-medium">{t('settings.relance.col.recallIn')}</th>
              <th className="px-3 py-2 font-medium">{t('settings.relance.col.who')}</th>
              <th className="px-3 py-2 font-medium">{t('settings.relance.col.action')}</th>
            </tr>
          </thead>
          <tbody>
            {p.attempts.map((row) => {
              const isLast = row.attempt === p.maxAttempts
              return (
                <tr
                  key={row.attempt}
                  className="border-b border-neutral-100 last:border-b-0 dark:border-white/[0.06]"
                >
                  <td className="px-3 py-2 text-neutral-800 dark:text-neutral-100">
                    {t('settings.relance.attemptN', { n: row.attempt })}
                    {isLast ? (
                      <span className="ms-2 text-body-xs text-amber-700 dark:text-amber-300">
                        {t('settings.relance.lastAttempt')}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    {isLast ? (
                      <span className="text-neutral-400">—</span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <select
                          className={cn(sx.control, 'min-w-[10rem]')}
                          disabled={!canManage}
                          value={row.delayPreset}
                          onChange={(e) =>
                            patchAttempt(row.attempt, {
                              delayPreset: e.target.value as RelanceDelayPreset,
                            })
                          }
                        >
                          {DELAYS.map((d) => (
                            <option key={d} value={d}>
                              {t(`settings.relance.delay.${d}` as MessageKey)}
                            </option>
                          ))}
                        </select>
                        {row.delayPreset === 'custom' ? (
                          <span className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              className={cn(sx.control, 'w-20')}
                              disabled={!canManage}
                              value={row.customMinutes}
                              onChange={(e) =>
                                patchAttempt(row.attempt, {
                                  customMinutes: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                            />
                            <span className="text-body-sm text-neutral-500">
                              {t('settings.relance.customMinutes')}
                            </span>
                          </span>
                        ) : null}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {isLast ? (
                      <span className="text-neutral-400">—</span>
                    ) : (
                      <select
                        className={cn(sx.control, 'min-w-[10rem]')}
                        disabled={!canManage}
                        value={row.who}
                        onChange={(e) =>
                          patchAttempt(row.attempt, { who: e.target.value as RelanceWho })
                        }
                      >
                        {WHOS.map((w) => (
                          <option key={w} value={w}>
                            {t(`settings.relance.who.${w}` as MessageKey)}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {isLast ? (
                      <span className="text-neutral-400">—</span>
                    ) : (
                      <select
                        className={cn(sx.control, 'min-w-[12rem]')}
                        disabled={!canManage}
                        value={row.action === 'sms_auto' ? 'none' : row.action}
                        onChange={(e) =>
                          patchAttempt(row.attempt, { action: e.target.value as RelanceAction })
                        }
                      >
                        {ACTIONS.map((a) => (
                          <option key={a} value={a}>
                            {t(`settings.relance.action.${a}` as MessageKey)}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <label className="block max-w-lg">
        <span className="mb-1 block text-label-sm font-medium text-neutral-500">
          {t('settings.relance.afterLast')}
        </span>
        <select
          className={cn(sx.control, 'w-full')}
          disabled={!canManage}
          value={p.afterLast}
          onChange={(e) =>
            onChange({ ...p, afterLast: e.target.value as RelanceAfterLast })
          }
        >
          {AFTER_LAST.map((v) => (
            <option key={v} value={v}>
              {t(`settings.relance.afterLast.${v}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-body-md text-neutral-700 dark:text-neutral-200">
        <input
          type="checkbox"
          className="size-4 rounded border-neutral-300"
          disabled={!canManage}
          checked={p.afterLastSuggestWhatsApp}
          onChange={(e) => onChange({ ...p, afterLastSuggestWhatsApp: e.target.checked })}
        />
        {t('settings.relance.afterLastSuggestWa')}
      </label>

      <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-700">
        <p className="mb-2 text-label font-medium text-neutral-800 dark:text-neutral-100">
          {t('settings.relance.reportsTitle')}
        </p>
        <p className="mb-3 text-body-md text-neutral-500 dark:text-neutral-400">
          {t('settings.relance.reportsDesc')}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-label-sm font-medium text-neutral-500">
              {t('settings.relance.reportsMax')}
            </span>
            <input
              type="number"
              min={1}
              max={10}
              className={cn(sx.control, 'w-full')}
              disabled={!canManage}
              value={p.reportsMax}
              onChange={(e) =>
                onChange({
                  ...p,
                  reportsMax: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                })
              }
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-label-sm font-medium text-neutral-500">
              {t('settings.relance.reportsAfter')}
            </span>
            <select
              className={cn(sx.control, 'w-full')}
              disabled={!canManage}
              value={p.reportsAfter}
              onChange={(e) =>
                onChange({ ...p, reportsAfter: e.target.value as RelanceReportsAfter })
              }
            >
              {REPORTS_AFTER.map((v) => (
                <option key={v} value={v}>
                  {t(`settings.relance.reportsAfter.${v}` as MessageKey)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="rounded-lg bg-neutral-50 px-3 py-2 text-body-md text-neutral-600 dark:bg-white/[0.04] dark:text-neutral-300">
        <span className="font-medium text-neutral-800 dark:text-neutral-100">
          {t('settings.relance.preview')}
          {': '}
        </span>
        {t('settings.relance.previewSample', { finale: t(finaleKey) })}
      </div>
    </div>
  )
}
