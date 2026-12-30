import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, toast, useConfirm } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { hasUiPermission } from '@/auth/access'
import { Banner } from '@/components/ui/banner'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { fetchOwnCouriersBeforeIntigo, passOwnCouriersToIntigo } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'

/** Owner / admin: orders still on « Mes propres livreurs » after Intigo was connected. */
export function PassToIntigoBanner() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const allowed = hasUiPermission('shipping.transmit') || hasUiPermission('orders.change_carrier')

  const pendingQ = useQuery({
    queryKey: scope ? queryKeys.orders.ownCouriersBeforeIntigo(scope) : ['orders', 'ownCouriersBeforeIntigo', 'off'],
    queryFn: () => fetchOwnCouriersBeforeIntigo(token!),
    enabled: Boolean(token && scope && allowed),
    staleTime: 30_000,
  })

  const count = pendingQ.data?.count ?? 0
  if (!allowed || count <= 0) return null

  async function pass() {
    if (!token || busy) return
    const ok = await confirm({
      title: t('orders.passToIntigo.action'),
      description: t('orders.passToIntigo.confirm', { count }),
      confirmLabel: t('orders.passToIntigo.action'),
      cancelLabel: t('common.cancel'),
    })
    if (!ok) return
    setBusy(true)
    try {
      const res = await passOwnCouriersToIntigo(token)
      toast.success(t('orders.passToIntigo.done', { count: res.count }))
      if (scope) {
        void qc.invalidateQueries({ queryKey: queryKeys.orders.ownCouriersBeforeIntigo(scope) })
        void qc.invalidateQueries({ queryKey: queryKeys.orders.all(scope) })
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Banner
      tone="warning"
      role="status"
      title={t('orders.passToIntigo.title', { count })}
      description={t('orders.passToIntigo.body')}
      actions={
        <Button type="button" variant="secondary" size="sm" loading={busy} onClick={() => void pass()}>
          {t('orders.passToIntigo.action')}
        </Button>
      }
    />
  )
}
