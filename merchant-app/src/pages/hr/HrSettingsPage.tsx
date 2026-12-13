import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, SkeletonBar, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { getHrAdapter } from '@/lib/hr-adapter'
import type { HrSettings, PatchHrSettingsInput } from '@/lib/hr-types'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

import { HrField, HrPageChrome, HrSection, hrInputClass } from '@/pages/hr/hr-ui'
import { HrVariablePrimesSection } from '@/pages/hr/HrVariablePrimesSection'

export function HrSettingsPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t, locale } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])

  const settingsKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'settings'] as const) : null),
    [scope],
  )

  const { data, isPending } = useQuery({
    queryKey: settingsKey ?? ['hr', 'settings', 'idle'],
    queryFn: () => adapter.getSettings(),
    enabled: Boolean(settingsKey && token),
  })

  const [draft, setDraft] = useState<HrSettings | null>(null)

  useEffect(() => {
    if (data) setDraft(data)
  }, [data])

  const monthOptions = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en' : 'fr-TN', {
      month: 'long',
    })
    return Array.from({ length: 12 }, (_, i) => {
      const m = i + 1
      const label = fmt.format(new Date(2024, i, 1))
      return { value: m, label }
    })
  }, [locale])

  const saveMutation = useMutation({
    mutationFn: (patch: PatchHrSettingsInput) => adapter.patchSettings(patch),
    onSuccess: (next) => {
      if (settingsKey) qc.setQueryData(settingsKey, next)
      setDraft(next)
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  function save() {
    if (!draft || !data) return
    const patch: PatchHrSettingsInput = {}
    if (draft.leaveYearStartMonth !== data.leaveYearStartMonth) {
      patch.leaveYearStartMonth = draft.leaveYearStartMonth
    }
    if (draft.defaultAnnualLeaveDays !== data.defaultAnnualLeaveDays) {
      patch.defaultAnnualLeaveDays = draft.defaultAnnualLeaveDays
    }
    if (draft.taskPayEnabled !== data.taskPayEnabled) patch.taskPayEnabled = draft.taskPayEnabled
    if (draft.payrollVisibleToAdmins !== data.payrollVisibleToAdmins) {
      patch.payrollVisibleToAdmins = draft.payrollVisibleToAdmins
    }
    if (Object.keys(patch).length === 0) {
      toast.success(t('hr.settings.saved'))
      return
    }
    saveMutation.mutate(patch)
  }

  const ready = draft && !isPending

  return (
    <HrPageChrome title={t('hr.settings.title')} subtitle={t('hr.settings.subtitle')}>
      <HrSection>
        {ready ? (
          <div className="mx-auto max-w-lg space-y-5">
            <HrField label={t('hr.settings.leaveYear')}>
              <select
                className={hrInputClass()}
                value={draft.leaveYearStartMonth}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, leaveYearStartMonth: Number(e.target.value) } : d))
                }
              >
                {monthOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </HrField>
            <HrField label={t('hr.settings.annualDays')}>
              <input
                className={hrInputClass()}
                type="number"
                min={0}
                step={0.5}
                value={draft.defaultAnnualLeaveDays}
                onChange={(e) =>
                  setDraft((d) =>
                    d ? { ...d, defaultAnnualLeaveDays: Number(e.target.value) || 0 } : d,
                  )
                }
              />
            </HrField>
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-body-sm text-content">{t('hr.settings.primesEnabled')}</p>
                <p className="mt-0.5 text-body-xs text-content-secondary">
                  {t('hr.settings.primesEnabledHint')}
                </p>
              </div>
              <Switch
                size="sm"
                checked={draft.taskPayEnabled}
                onCheckedChange={(v) => setDraft((d) => (d ? { ...d, taskPayEnabled: v } : d))}
                aria-label={t('hr.settings.primesEnabled')}
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-body-sm text-content">{t('hr.settings.payrollVisible')}</span>
              <Switch
                size="sm"
                checked={draft.payrollVisibleToAdmins}
                onCheckedChange={(v) => setDraft((d) => (d ? { ...d, payrollVisibleToAdmins: v } : d))}
                aria-label={t('hr.settings.payrollVisible')}
              />
            </div>
            <div className="pt-2">
              <Button type="button" size="sm" disabled={saveMutation.isPending} onClick={save}>
                {t('hr.settings.save')}
              </Button>
            </div>
          </div>
        ) : (
          <div aria-busy="true" className="mx-auto max-w-lg space-y-4">
            <SkeletonBar width="100%" className="!h-9" />
            <SkeletonBar width="100%" className="!h-9" />
          </div>
        )}
      </HrSection>
      <HrVariablePrimesSection enabled={Boolean(draft?.taskPayEnabled)} />
    </HrPageChrome>
  )
}