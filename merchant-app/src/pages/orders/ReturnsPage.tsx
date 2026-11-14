import { useState } from 'react'
import { ScanLine } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { ScanBatchModal, type ScanBatchRow } from '@/components/scan/ScanBatchModal'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'

import { OrdersListView } from './OrdersListView'

export function ReturnsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const canReceive = can('returns.manage') || can('delivery.manage') || can('orders.manage')
  const [scanOpen, setScanOpen] = useState(false)
  const [rows, setRows] = useState<ScanBatchRow[]>([])

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1">
      {canReceive ? (
        <div className="flex shrink-0 items-center gap-2 px-4 pt-3 md:px-6">
          <Button type="button" onClick={() => setScanOpen(true)}>
            <ScanLine />
            {t('returnsUi.scan')}
            {rows.length > 0 ? (
              <span className="rounded-md bg-white/20 px-1.5 text-[11px] tabular-nums dark:bg-black/10">
                {rows.length}
              </span>
            ) : null}
          </Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1">
        <OrdersListView
          title={t('nav.orders.returns')}
          emptyKey="orders.returns.empty"
          label={t('nav.orders.returns')}
          status="RETURNED"
        />
      </div>
      {canReceive ? (
        <ScanBatchModal
          open={scanOpen}
          onOpenChange={setScanOpen}
          mode="returns"
          rows={rows}
          onRowsChange={setRows}
        />
      ) : null}
    </div>
  )
}
