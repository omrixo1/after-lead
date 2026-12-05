import { PackageCheck } from 'lucide-react'
import { DataTable, DataTableCell, DataTableRow, EmptyState, StatusBadge, dt } from '@afterlead/ui'

import { useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { Button } from '@/components/ui/button'
import { useI18n, type MessageKey } from '@/lib/i18n'
import type { WmsPackQueuePickState, WmsPackQueueRow } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

const PICK_STATE_KEYS: Record<WmsPackQueuePickState, MessageKey> = {
  NO_TASK: 'wms.st.packQueue.pick.NO_TASK',
  TO_PICK: 'wms.st.packQueue.pick.TO_PICK',
  PICKING: 'wms.st.packQueue.pick.PICKING',
  PICKED: 'wms.st.packQueue.pick.PICKED',
}

const PICK_STATE_TONE: Record<WmsPackQueuePickState, string> = {
  NO_TASK: dt.secondary,
  TO_PICK: 'text-amber-700 dark:text-amber-300',
  PICKING: 'text-sky-700 dark:text-sky-300',
  PICKED: 'text-emerald-700 dark:text-emerald-300',
}

/** Orders « En préparation » waiting at the pack station; a row starts (or resumes) packing. */
export function WmsPackQueue({
  rows,
  busyId,
  onStart,
}: {
  rows: WmsPackQueueRow[]
  busyId?: string | null
  onStart: (orderId: string) => void
}) {
  const { t } = useI18n()
  const chrome = useStickyTableChrome()
  return (
    <DataTable
      label={t('wms.st.packQueue.title')}
      density="compact"
      stickyTop={chrome.stickyTop}
      stickyChromeRef={chrome.stickyChromeRef}
      stickyChromeStuck={chrome.stickyChromeStuck}
      stickyAddon={
        <div
          ref={chrome.toolbarRowRef}
          className="border-b border-surface-border-subtle bg-card px-3 py-2"
        >
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t('wms.st.packQueue.title')}
          </span>
        </div>
      }
      isEmpty={rows.length === 0}
      empty={
        <EmptyState
          icon={PackageCheck}
          title={t('wms.st.packQueue.empty')}
          size="compact"
          className="mx-auto max-w-md"
        />
      }
      columns={[
        { id: 'order', header: t('wms.st.packQueue.col.order'), width: '34%' },
        { id: 'pick', header: t('wms.st.packQueue.col.pick'), width: '26%' },
        { id: 'carrier', header: t('wms.st.packQueue.col.carrier'), width: '18%' },
        { id: 'units', header: t('wms.st.packQueue.col.units'), width: '8%', align: 'end' },
        { id: 'action', header: '', width: '14%', align: 'end' },
      ]}
    >
      {rows.map((row) => {
        const packing = row.packStatus === 'OPEN'
        return (
          <DataTableRow key={row.id} onOpen={() => onStart(row.id)}>
            <DataTableCell>
              <span className={cn('flex items-center gap-1.5 font-medium', dt.primary)}>
                {row.externalNumber ? `#${row.externalNumber.replace(/^#/, '')}` : row.id.slice(-6)}
                {row.prepack ? (
                  <span title={`${row.prepack.code} — ${row.prepack.name}`}>
                    <StatusBadge tone="violet">{t('wmsHandout.prepack.badge')}</StatusBadge>
                  </span>
                ) : null}
              </span>
              <span className={cn('block truncate text-xs', dt.secondary)}>{row.customerName}</span>
            </DataTableCell>
            <DataTableCell>
              <span className={cn('block text-sm', packing ? 'text-sky-700 dark:text-sky-300' : PICK_STATE_TONE[row.pickState])}>
                {packing ? t('wms.st.packQueue.packing') : t(PICK_STATE_KEYS[row.pickState])}
              </span>
              {row.picker?.name ? (
                <span className={cn('block truncate text-xs', dt.secondary)}>
                  {t('wms.st.packQueue.byPicker', { name: row.picker.name })}
                </span>
              ) : null}
            </DataTableCell>
            <DataTableCell className={dt.secondary}>
              {row.carrierAccount?.name ?? t('wms.st.packQueue.noCarrier')}
            </DataTableCell>
            <DataTableCell align="end" className={dt.nums}>
              {row.units}
            </DataTableCell>
            <DataTableCell align="end">
              <Button
                size="sm"
                variant={packing ? 'secondary' : 'primary'}
                loading={busyId === row.id}
                onClick={(e) => {
                  e.stopPropagation()
                  onStart(row.id)
                }}
              >
                {packing ? t('wms.st.packQueue.resume') : t('wms.st.packQueue.start')}
              </Button>
            </DataTableCell>
          </DataTableRow>
        )
      })}
    </DataTable>
  )
}
