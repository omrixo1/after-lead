import { memo } from 'react'

import { TableCell, TableRow } from '@/components/ui/table'
import type { CodAppSettings, FulfillmentAppSettings } from '@/lib/app-settings-api'
import {
  COD_COLUMN_META,
  type CodColumnId,
} from '@/lib/cod-table-column-layout'
import type { CodConfirmationStatus, CodOrderConfirmation } from '@/lib/shopify-api'
import {
  codRowHasDialablePhone,
  dtf,
  formatOrderTotalAmountOnly,
  orderLineItemsTotalQty,
  orderSourceLabel,
  orderedProductLabel,
} from '@/pages/cod-confirmations/lib/cod-labels'
import type { CodTableRow as CodTableRowData } from '@/pages/cod-confirmations/lib/cod-table-rows'
import { cn } from '@/lib/utils'

import { CodAttemptsColumn } from './columns/CodAttemptsColumn'
import { CodCallColumn } from './columns/CodCallColumn'
import { CodClientColumn } from './columns/CodClientColumn'
import { CodConfirmColumn } from './columns/CodConfirmColumn'
import { CodDeliveryBadge } from './columns/CodDeliveryBadge'
import { CodDeliveryStatusColumn } from './columns/CodDeliveryStatusColumn'
import { CodDetailsColumn } from './columns/CodDetailsColumn'
import { CodOrderColumn } from './columns/CodOrderColumn'
import { CodPhoneColumn } from './columns/CodPhoneColumn'
import type { CodRowActions } from './columns/cod-row-actions'
import { codTableRowCellClass } from './columns/cod-table-row-cell-class'

export type CodTableRowProps = {
  row: CodTableRowData
  conf: CodOrderConfirmation | undefined
  visibleColumnOrder: CodColumnId[]
  widthOf: (colId: CodColumnId) => number
  selected: boolean
  onSelectedChange: (orderId: number, selected: boolean) => void
  markStatusMenuOrderId: number | null
  onMarkStatusMenuOrderIdChange: (orderId: number | null) => void
  savingOrderId: number | null
  codSettings: CodAppSettings | null
  fulfillmentSettings: FulfillmentAppSettings | null
  deliveryDropdownOptions: Array<'internal' | 'externe' | 'fulfillment'>
  enabledMarkOptions: { value: CodConfirmationStatus; label: string }[]
  enabledDisqualReasonOptions: { slug: string; label: string }[]
  rowActions: CodRowActions
  onError: (message: string) => void
}

function codTableRowPropsAreEqual(prev: CodTableRowProps, next: CodTableRowProps): boolean {
  if (prev.conf !== next.conf) return false
  if (prev.row !== next.row) return false
  if (prev.selected !== next.selected) return false
  if (prev.visibleColumnOrder !== next.visibleColumnOrder) return false
  if (prev.widthOf !== next.widthOf) return false
  if (prev.codSettings !== next.codSettings) return false
  if (prev.fulfillmentSettings !== next.fulfillmentSettings) return false
  if (prev.deliveryDropdownOptions !== next.deliveryDropdownOptions) return false
  if (prev.enabledMarkOptions !== next.enabledMarkOptions) return false
  if (prev.enabledDisqualReasonOptions !== next.enabledDisqualReasonOptions) return false
  if (prev.rowActions !== next.rowActions) return false
  if (prev.onError !== next.onError) return false
  if (prev.onSelectedChange !== next.onSelectedChange) return false
  if (prev.onMarkStatusMenuOrderIdChange !== next.onMarkStatusMenuOrderIdChange) return false

  const orderId =
    prev.row.type === 'doublon_group' ? prev.row.representative.id : prev.row.order.id

  if (prev.markStatusMenuOrderId !== next.markStatusMenuOrderId) {
    if (prev.markStatusMenuOrderId === orderId || next.markStatusMenuOrderId === orderId) return false
  }
  if (prev.savingOrderId !== next.savingOrderId) {
    if (prev.savingOrderId === orderId || next.savingOrderId === orderId) return false
  }
  return true
}

function CodTableRowInner({
  row,
  conf,
  visibleColumnOrder,
  widthOf,
  selected,
  onSelectedChange,
  markStatusMenuOrderId,
  onMarkStatusMenuOrderIdChange,
  savingOrderId,
  codSettings,
  fulfillmentSettings,
  deliveryDropdownOptions,
  enabledMarkOptions,
  enabledDisqualReasonOptions,
  rowActions,
  onError,
}: CodTableRowProps) {
  const order = row.type === 'doublon_group' ? row.representative : row.order
  const doublonGroupOrders = row.type === 'doublon_group' ? row.orders : null
  const status: CodConfirmationStatus = conf?.status ?? 'pending'
  const radioGroupValue: CodConfirmationStatus | undefined =
    status === 'pending' ? undefined : status
  const hasDialablePhone = codRowHasDialablePhone(order, conf)

  function cellContent(colId: CodColumnId) {
    switch (colId) {
      case 'order':
        return (
          <CodOrderColumn
            order={order}
            doublonGroupOrders={doublonGroupOrders}
            rowActions={rowActions}
          />
        )
      case 'orderTotal':
        return formatOrderTotalAmountOnly(order)
      case 'qty':
        return orderLineItemsTotalQty(order)
      case 'client':
        return <CodClientColumn order={order} />
      case 'source':
        return orderSourceLabel(order)
      case 'call':
        return (
          <CodCallColumn
            order={order}
            status={status}
            conf={conf}
            radioGroupValue={radioGroupValue}
            hasDialablePhone={hasDialablePhone}
            markStatusMenuOrderId={markStatusMenuOrderId}
            onMarkStatusMenuOrderIdChange={onMarkStatusMenuOrderIdChange}
            savingOrderId={savingOrderId}
            enabledMarkOptions={enabledMarkOptions}
            enabledDisqualReasonOptions={enabledDisqualReasonOptions}
            codSettings={codSettings}
            onError={onError}
            rowActions={rowActions}
          />
        )
      case 'confirm':
        return (
          <CodConfirmColumn
            order={order}
            status={status}
            conf={conf}
            hasDialablePhone={hasDialablePhone}
            savingOrderId={savingOrderId}
            rowActions={rowActions}
          />
        )
      case 'attempts':
        return <CodAttemptsColumn conf={conf} codSettings={codSettings} />
      case 'phone':
        return <CodPhoneColumn order={order} conf={conf} />
      case 'product':
        return orderedProductLabel(order)
      case 'delivery':
        return (
          <CodDeliveryBadge
            order={order}
            conf={conf}
            status={status}
            deliveryDropdownOptions={deliveryDropdownOptions}
            fulfillmentSettings={fulfillmentSettings}
          />
        )
      case 'created':
        return dtf.format(new Date(order.created_at))
      case 'status':
        return (
          <CodDeliveryStatusColumn
            order={order}
            conf={conf}
            status={status}
            fulfillmentSettings={fulfillmentSettings}
          />
        )
      case 'details':
        return <CodDetailsColumn order={order} rowActions={rowActions} />
      default:
        return null
    }
  }

  return (
    <TableRow>
      <TableCell className="w-10 px-2 align-middle">
        <input
          type="checkbox"
          aria-label={`Selectionner la commande ${order.name}`}
          data-row-select="true"
          checked={selected}
          onChange={(e) => onSelectedChange(order.id, e.currentTarget.checked)}
          className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
        />
      </TableCell>
      {visibleColumnOrder.map((colId) => {
        const meta = COD_COLUMN_META[colId]
        return (
          <TableCell
            key={colId}
            className={cn('min-w-0 px-1.5 py-1', codTableRowCellClass(colId))}
            style={{
              width: widthOf(colId),
              minWidth: meta.minWidth,
              maxWidth: meta.maxWidth,
            }}
          >
            {cellContent(colId)}
          </TableCell>
        )
      })}
    </TableRow>
  )
}

export const CodTableRow = memo(CodTableRowInner, codTableRowPropsAreEqual)
