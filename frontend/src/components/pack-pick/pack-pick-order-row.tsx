import { ChevronDown, Eye, FileText, Loader2, PackageOpen } from 'lucide-react'
import { memo, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { TableCell, TableRow } from '@/components/ui/table'
import type { PackPickOrder, PackPickView } from '@/lib/pack-pick-api'
import { academySuccessOutlineBadge } from '@/lib/academy-ui'
import type { AdminUserRow } from '@/lib/users-api'
import { cn } from '@/lib/utils'

function orderNumber(row: PackPickOrder) {
  return row.order.sourceOrderNumber || row.order.sourceOrderId || row.order.id
}

function lineItemsLabel(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return '—'
  const first = raw[0] as Record<string, unknown>
  const title = String(first.title ?? first.name ?? 'Produit')
  const quantity = Number(first.quantity ?? 1)
  const extra = raw.length - 1
  return `${title}${Number.isFinite(quantity) ? ` x${quantity}` : ''}${extra > 0 ? ` +${extra}` : ''}`
}

function addressLabel(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '—'
  const o = raw as Record<string, unknown>
  const parts = [o.address1, o.address2, o.city, o.province, o.zip, o.country]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
  return parts.length ? parts.join(', ') : '—'
}

function statusLabel(status: PackPickOrder['status']) {
  const labels: Record<PackPickOrder['status'], string> = {
    PENDING_PACK: 'À emballer',
    PACKED: 'Emballé',
    ASSIGNED: 'Assigné',
    OUT_FOR_DELIVERY: 'En livraison',
    DELIVERED: 'Livré',
    READY_FOR_PICKUP: 'Prêt transporteur',
    HANDED_TO_CARRIER: 'Remis transporteur',
    CANCELLED: 'Annulé',
  }
  return labels[status]
}

function badgeClass(status: PackPickOrder['status']) {
  if (status === 'DELIVERED' || status === 'HANDED_TO_CARRIER') {
    return academySuccessOutlineBadge
  }
  if (status === 'ASSIGNED' || status === 'OUT_FOR_DELIVERY') {
    return 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300'
  }
  if (status === 'PACKED') {
    return academySuccessOutlineBadge
  }
  if (status === 'READY_FOR_PICKUP') {
    return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
  }
  return 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-300'
}

function driverDisplayName(user: AdminUserRow) {
  return user.fullName?.trim() || user.email
}

type PackPickCarrierFieldsProps = {
  row: PackPickOrder
  busy: boolean
  onHandoff: (payload: { carrierName: string; trackingNumber: string }) => void
}

const PackPickCarrierFields = memo(function PackPickCarrierFields({
  row,
  busy,
  onHandoff,
}: PackPickCarrierFieldsProps) {
  const [carrierName, setCarrierName] = useState(row.carrierName ?? '')
  const [trackingNumber, setTrackingNumber] = useState(row.trackingNumber ?? '')

  return (
    <div className="grid min-w-[252px] gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <Input
        value={carrierName}
        onChange={(e) => setCarrierName(e.target.value)}
        placeholder="Transporteur"
        className="h-8"
        disabled={busy}
      />
      <Input
        value={trackingNumber}
        onChange={(e) => setTrackingNumber(e.target.value)}
        placeholder="Tracking"
        className="h-8"
        disabled={busy}
      />
      <Button
        size="sm"
        disabled={busy}
        onClick={() => onHandoff({ carrierName, trackingNumber })}
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Remis
      </Button>
    </div>
  )
})

const packPickRowCheckboxClass =
  'size-4 shrink-0 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50'

type PackPickOrderRowProps = {
  row: PackPickOrder
  view: PackPickView
  busy: boolean
  bulkBusy?: boolean
  /** Colonne cases visible (vue à emballer / prêt livreur). */
  selectionColumnVisible?: boolean
  /** Cette ligne peut être cochée. */
  selectionEnabled?: boolean
  selected?: boolean
  onToggleSelect?: (id: string) => void
  drivers: AdminUserRow[]
  driversLoading: boolean
  onPrint: (row: PackPickOrder) => void
  onMarkPacked: (id: string) => void
  onAssignDriver: (id: string, name: string, driverId: string) => void
  onHandToCarrier: (id: string, payload: { carrierName: string; trackingNumber: string }) => void
  onOutForDelivery: (id: string) => void
  onShowDetails: (row: PackPickOrder) => void
}

export const PackPickOrderRow = memo(function PackPickOrderRow({
  row,
  view,
  busy,
  bulkBusy = false,
  selectionColumnVisible = false,
  selectionEnabled = false,
  selected = false,
  onToggleSelect,
  drivers,
  driversLoading,
  onPrint,
  onMarkPacked,
  onAssignDriver,
  onHandToCarrier,
  onOutForDelivery,
  onShowDetails,
}: PackPickOrderRowProps) {
  const rowDisabled = busy || bulkBusy
  let action: React.ReactNode = <span className="text-xs text-muted-foreground">—</span>

  if (view === 'to-pack') {
    action = (
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={rowDisabled}
          title="Imprimer le bon de commande"
          aria-label="Imprimer le bon de commande"
          onClick={() => onPrint(row)}
        >
          <FileText className="size-4 shrink-0" aria-hidden />
          Bon
        </Button>
        <Button
          size="sm"
          className="gap-1.5"
          disabled={rowDisabled}
          aria-busy={busy}
          title="Marquer comme emballé"
          aria-label="Marquer comme emballé"
          onClick={() => onMarkPacked(row.id)}
        >
          {busy ? (
            <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          ) : (
            <PackageOpen className="size-4 shrink-0" aria-hidden />
          )}
          {busy ? '…' : 'Emballé'}
        </Button>
      </div>
    )
  } else if (view === 'ready' && row.fulfillmentType === 'LIVRAISON_INTERNE') {
    const assignedLabel = row.assignedDriverName?.trim()
    action = (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || driversLoading}
            className="min-w-[150px] justify-between gap-1.5 rounded-lg"
          >
            {busy || driversLoading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            <span className="truncate">{assignedLabel || 'Assigner livreur'}</span>
            <ChevronDown className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel>Livreur</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {drivers.length === 0 ? (
            <DropdownMenuItem disabled>Aucun livreur disponible</DropdownMenuItem>
          ) : (
            drivers.map((driver) => {
              const name = driverDisplayName(driver)
              return (
                <DropdownMenuItem
                  key={driver.id}
                  onSelect={() => onAssignDriver(row.id, name, driver.id)}
                >
                  <span className="truncate">{name}</span>
                </DropdownMenuItem>
              )
            })
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  } else if (view === 'ready' && row.fulfillmentType === 'LIVRAISON_EXTERNE') {
    action = (
      <PackPickCarrierFields
        row={row}
        busy={busy}
        onHandoff={(payload) => onHandToCarrier(row.id, payload)}
      />
    )
  } else if (view === 'in-progress' && row.status === 'ASSIGNED') {
    action = (
      <Button size="sm" disabled={busy} onClick={() => onOutForDelivery(row.id)}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Sortie livreur
      </Button>
    )
  } else if (view === 'in-progress' && row.status === 'OUT_FOR_DELIVERY') {
    action = <span className="text-xs text-muted-foreground">En attente livreur</span>
  }

  return (
    <TableRow className={cn((busy || bulkBusy) && 'opacity-60', selected && 'bg-muted/30')}>
      {selectionColumnVisible ? (
        <TableCell className="w-10 px-2 text-center">
          {selectionEnabled ? (
            <input
              type="checkbox"
              className={packPickRowCheckboxClass}
              aria-label={`Sélectionner la commande ${orderNumber(row)}`}
              checked={selected}
              disabled={rowDisabled}
              onChange={() => onToggleSelect?.(row.id)}
            />
          ) : null}
        </TableCell>
      ) : null}
      <TableCell className="font-medium">
        <div>#{orderNumber(row)}</div>
      </TableCell>
      <TableCell>
        <div>{row.order.customerName || '—'}</div>
      </TableCell>
      <TableCell className="max-w-[260px] truncate">{lineItemsLabel(row.order.lineItems)}</TableCell>
      <TableCell className="max-w-[320px] truncate">{addressLabel(row.order.shippingAddress)}</TableCell>
      <TableCell>
        <Badge variant="outline" className={badgeClass(row.status)}>
          {statusLabel(row.status)}
        </Badge>
      </TableCell>
      <TableCell>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2 text-xs"
          onClick={() => onShowDetails(row)}
        >
          <Eye className="size-3.5 shrink-0" aria-hidden />
          Détails
        </Button>
      </TableCell>
      <TableCell className="text-right">{action}</TableCell>
    </TableRow>
  )
})
