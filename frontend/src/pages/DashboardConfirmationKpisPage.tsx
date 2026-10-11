import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'

import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { ConfirmationKpisPanel } from '@/components/dashboard/confirmation-kpis-panel'
import { ErpSegmentedViewBar } from '@/components/shared/erp-segmented-view-bar'
import { ErpChannelHeaderSelect } from '@/components/shared/erp-channel-header-select'
import { useAuth } from '@/auth/auth-context'
import {
  getActiveShopifyShopDomain,
  setActiveShopifyShopDomain,
} from '@/lib/active-shopify-shop'
import type { ConfirmationKpiScope } from '@/lib/dashboard-confirmation-kpis-api'
import {
  channelIntegrationsQueryKey,
  CHANNEL_INTEGRATIONS_STALE_MS,
  listInventoryChannelIntegrations,
  type ChannelIntegrationSummary,
} from '@/lib/inventory-api'
import { useQuery } from '@tanstack/react-query'

export const DASHBOARD_CONFIRMATION_KPI_VUE_PARAM = 'vue' as const

export type DashboardConfirmationKpiVue = ConfirmationKpiScope

const CONFIRMATION_KPI_VIEWS: { value: DashboardConfirmationKpiVue; label: string }[] = [
  { value: 'interne', label: 'Confirmation interne' },
  { value: 'externe', label: 'Confirmation externe' },
]

function parseConfirmationKpiVue(raw: string | null): DashboardConfirmationKpiVue {
  if (raw === 'externe') return 'externe'
  if (raw === 'interne' || raw === 'cod') return 'interne'
  return 'interne'
}

function initialChannelIntegrationId(channels: ChannelIntegrationSummary[]): string {
  const activeShop = getActiveShopifyShopDomain()
  if (activeShop) {
    const match = channels.find((c) => c.shopDomain === activeShop)
    if (match) return match.id
  }
  if (channels.length === 1) return channels[0]!.id
  return ''
}

/** KPIs confirmation — vues interne et externe. */
export function DashboardConfirmationKpisPage() {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? undefined
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const [searchParams, setSearchParams] = useSearchParams()
  const [channelIntegrationId, setChannelIntegrationId] = useState('')

  const vue = useMemo(
    () => parseConfirmationKpiVue(searchParams.get(DASHBOARD_CONFIRMATION_KPI_VUE_PARAM)),
    [searchParams],
  )

  const channelsQ = useQuery({
    queryKey: channelIntegrationsQueryKey(tenantId),
    queryFn: () => listInventoryChannelIntegrations(token!, tenantId),
    enabled: Boolean(token),
    staleTime: CHANNEL_INTEGRATIONS_STALE_MS,
  })

  const channels = channelsQ.data ?? []

  useEffect(() => {
    if (channels.length === 0) return
    setChannelIntegrationId((prev) => {
      if (prev && channels.some((c) => c.id === prev)) return prev
      return initialChannelIntegrationId(channels)
    })
  }, [channels])

  const onChannelChange = useCallback(
    (id: string) => {
      setChannelIntegrationId(id)
      const channel = channels.find((c) => c.id === id)
      if (channel?.shopDomain) setActiveShopifyShopDomain(channel.shopDomain)
    },
    [channels],
  )

  useLayoutEffect(() => {
    if (channels.length === 0 && !channelsQ.isLoading) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }
    setPageHeaderEnd(
      <div className="flex items-center gap-2">
        <ErpChannelHeaderSelect
          id="confirmation-kpis-channel"
          channels={channels}
          value={channelIntegrationId}
          onChange={onChannelChange}
          loading={channelsQ.isLoading}
        />
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    channelIntegrationId,
    channels,
    channelsQ.isLoading,
    onChannelChange,
    setPageHeaderEnd,
  ])

  const setVue = useCallback(
    (next: DashboardConfirmationKpiVue) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          if (next === 'interne') {
            params.delete(DASHBOARD_CONFIRMATION_KPI_VUE_PARAM)
          } else {
            params.set(DASHBOARD_CONFIRMATION_KPI_VUE_PARAM, next)
          }
          return params
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  return (
    <div className="mx-auto w-full max-w-[var(--erp-content-max-width,1642px)] space-y-6 pb-10">
      <ErpSegmentedViewBar
        ariaLabel="Vues KPIs confirmation"
        options={CONFIRMATION_KPI_VIEWS}
        value={vue}
        onChange={setVue}
      />
      {vue === 'interne' ? (
        <ConfirmationKpisPanel scope={vue} channelIntegrationId={channelIntegrationId} />
      ) : (
        <div
          className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 py-10 text-center dark:border-border dark:bg-muted/20"
          role="status"
        >
          <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
            Confirmation externe — à venir
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs text-muted-foreground">
            Les KPIs de cette vue seront branchés sur une source dédiée. Utilisez{' '}
            <span className="font-medium text-foreground">Confirmation interne</span> pour les
            indicateurs de la file confirmation agents.
          </p>
        </div>
      )}
    </div>
  )
}
