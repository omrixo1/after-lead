import { useState } from 'react'
import { ScanLine } from 'lucide-react'

import { ScanBatchModal, type ScanBatchRow } from '@/components/scan/ScanBatchModal'
import { useI18n } from '@/lib/i18n'

import { OrdersListView } from './OrdersListView'

export function ReturnsPage() {
  const { t } = useI18n()
  const [scanOpen, setScanOpen] = useState(false)
  const [rows, setRows] = useState<ScanBatchRow[]>([])

  return (
    <div className="flex h-full min-h-0 flex-col bg-neutral-100 dark:bg-neutral-950">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3 md:px-6">
        <button
          type="button"
          onClick={() => setScanOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white dark:bg-white dark:text-neutral-900"
        >
          <ScanLine className="size-3.5" />
          Scanner
          {rows.length > 0 ? (
            <span className="rounded-md bg-white/20 px-1.5 text-[11px] tabular-nums dark:bg-black/10">
              {rows.length}
            </span>
          ) : null}
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <OrdersListView
          title={t('nav.orders.returns')}
          emptyKey="orders.returns.empty"
          label={t('nav.orders.returns')}
          status="RETURNED"
        />
      </div>
      <ScanBatchModal
        open={scanOpen}
        onOpenChange={setScanOpen}
        mode="returns"
        rows={rows}
        onRowsChange={setRows}
      />
    </div>
  )
}
