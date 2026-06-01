import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  ConfirmationKpisDashboard,
  ConfirmationKpisDashboardSkeleton,
} from '@/components/dashboard/confirmation-kpis-dashboard'
import {
  buildConfirmationFulfillmentOptions,
  ConfirmationKpisToolbar,
  type ConfirmationKpisPeriodPreset,
} from '@/components/dashboard/confirmation-kpis-toolbar'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import {
  getConfirmationKpiAgents,
  getDashboardConfirmationKpis,
  type ConfirmationKpiScope,
} from '@/lib/dashboard-confirmation-kpis-api'
import type { AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'
import { getFulfillmentAppSettings } from '@/lib/app-settings-api'

function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function ymdDaysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return formatYmd(d)
}

function defaultPeriod7d(): { from: string; to: string } {
  const today = formatYmd(new Date())
  return { from: ymdDaysAgo(6), to: today }
}

function toIsoRange(fromYmd: string, toYmd: string) {
  const from = new Date(fromYmd + 'T00:00:00')
  const to = new Date(toYmd + 'T23:59:59.999')
  return {
    fromIso: Number.isNaN(from.getTime()) ? undefined : from.toISOString(),
    toIso: Number.isNaN(to.getTime()) ? undefined : to.toISOString(),
  }
}

type ConfirmationKpisPanelProps = {
  scope: ConfirmationKpiScope
  channelIntegrationId: string
}

export function ConfirmationKpisPanel({
  scope,
  channelIntegrationId,
}: ConfirmationKpisPanelProps) {
  const { token } = useAuth()
  const { isReady: fulfillmentNavReady } = useFulfillmentNavigation()
  const [period, setPeriod] = useState(defaultPeriod7d)
  const [preset, setPreset] = useState<ConfirmationKpisPeriodPreset>('7d')
  const [agentUserId, setAgentUserId] = useState('')
  const [fulfillmentType, setFulfillmentType] = useState<
    AnalyticsFulfillmentBreakdownRow['type'] | ''
  >('')

  const range = useMemo(() => toIsoRange(period.from, period.to), [period.from, period.to])

  const filterBase = useMemo(
    () => ({
      scope,
      from: range.fromIso,
      to: range.toIso,
      channelIntegrationId: channelIntegrationId || undefined,
    }),
    [scope, range.fromIso, range.toIso, channelIntegrationId],
  )

  const settingsQ = useQuery({
    queryKey: ['fulfillment-app-settings'],
    queryFn: () => getFulfillmentAppSettings(token!),
    enabled: Boolean(token) && fulfillmentNavReady,
    staleTime: 60_000,
  })

  const agentsQ = useQuery({
    queryKey: ['confirmation-kpi-agents', filterBase],
    queryFn: () => getConfirmationKpiAgents(token!, filterBase),
    enabled: Boolean(token),
    staleTime: 60_000,
  })

  const kpiQ = useQuery({
    queryKey: [
      'dashboard-confirmation-kpis',
      scope,
      period.from,
      period.to,
      channelIntegrationId,
      agentUserId,
      fulfillmentType,
    ],
    queryFn: () =>
      getDashboardConfirmationKpis(token!, {
        ...filterBase,
        agentUserId: agentUserId || undefined,
        fulfillmentType: fulfillmentType || undefined,
      }),
    enabled: Boolean(token),
    staleTime: 60_000,
  })

  const fulfillmentOptions = buildConfirmationFulfillmentOptions(
    settingsQ.data?.fulfillmentActiveModes ?? [],
  )

  return (
    <div className="space-y-4">
      <ConfirmationKpisToolbar
        periodFrom={period.from}
        periodTo={period.to}
        onPeriodApply={(from, to) => {
          setPeriod({ from, to })
          setPreset('custom')
        }}
        preset={preset}
        onPresetApply={(key) => {
          const today = formatYmd(new Date())
          const ranges = {
            today: { from: today, to: today },
            '2d': { from: ymdDaysAgo(1), to: today },
            '7d': { from: ymdDaysAgo(6), to: today },
            '30d': { from: ymdDaysAgo(29), to: today },
          }
          setPeriod(ranges[key])
          setPreset(key)
        }}
        agents={agentsQ.data?.agents ?? []}
        agentUserId={agentUserId}
        onAgentChange={setAgentUserId}
        agentsLoading={agentsQ.isLoading}
        fulfillmentOptions={fulfillmentOptions}
        fulfillmentType={fulfillmentType}
        onFulfillmentChange={setFulfillmentType}
      />
      {kpiQ.isLoading ? <ConfirmationKpisDashboardSkeleton /> : null}
      {kpiQ.isError ? (
        <p className="text-sm text-destructive">
          {kpiQ.error instanceof Error ? kpiQ.error.message : 'Impossible de charger les KPIs.'}
        </p>
      ) : null}
      {kpiQ.data ? <ConfirmationKpisDashboard data={kpiQ.data} /> : null}
    </div>
  )
}
