import { Link, useNavigate } from 'react-router-dom'
import { Check, ChevronDown, CircleSlash, Warehouse } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'

function InactiveBadge() {
  const { t } = useI18n()
  return (
    <span className="rounded-full bg-amber-500/15 px-1.5 py-px text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
      {t('wms.wh.inactive')}
    </span>
  )
}

/** Top bar warehouse picker for WMS pages; the choice is remembered per user. */
export function WarehouseSwitcher({ className }: { className?: string }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { warehouseId, warehouse, warehouses, select } = useWmsWarehouse()
  if (!warehouse) return null

  const label = (
    <>
      <Warehouse className="size-3.5 shrink-0 text-neutral-500" />
      <span className="truncate">{warehouse.name}</span>
      {warehouse.active === false ? <InactiveBadge /> : null}
    </>
  )

  if (warehouses.length <= 1) {
    return (
      <span className={cn('flex min-w-0 items-center gap-1.5 text-sm font-medium', className)}>{label}</span>
    )
  }

  const pick = (id: string) => {
    select(id)
    const m = window.location.pathname.match(/\/app\/wms\/warehouses\/([^/]+)/)
    if (m) navigate(window.location.pathname.replace(m[1]!, id) + window.location.search)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('wms.wh.switch', { name: warehouse.name })}
          className={cn('h-8 max-w-64 gap-1.5 rounded-lg px-2.5 text-sm', className)}
        >
          {label}
          <ChevronDown className="size-3.5 shrink-0 text-neutral-400" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-neutral-500">{t('wms.wh.label')}</DropdownMenuLabel>
        {warehouses.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => pick(w.id)} className="gap-2">
            {w.id === warehouseId ? <Check className="size-3.5" /> : <span className="size-3.5" aria-hidden />}
            <span className="min-w-0 flex-1 truncate">{w.name}</span>
            {w.active === false ? <InactiveBadge /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/app/products/locations">{t('wms.wh.manage')}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Shown instead of a task/wave that lives in another warehouse than the selected one. */
export function WmsOtherWarehouseNotice({ warehouseId, backTo }: { warehouseId: string; backTo: string }) {
  const { t } = useI18n()
  const { warehouse: current, warehouses, select } = useWmsWarehouse()
  const other = warehouses.find((w) => w.id === warehouseId) ?? null
  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4 text-sm">
      <p className="flex items-center gap-2 font-medium text-amber-900 dark:text-amber-100">
        <Warehouse className="size-4 shrink-0" />
        {t('wms.wh.otherTitle')}
      </p>
      <p className="mt-1 text-amber-900/80 dark:text-amber-100/80">
        {t('wms.wh.otherBody', { other: other?.name ?? t('wms.wh.otherUnknown'), current: current?.name ?? '—' })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {other ? (
          <Button size="sm" onClick={() => select(other.id)}>
            {t('wms.wh.otherSwitch', { name: other.name })}
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" asChild>
          <Link to={backTo}>{t('wms.st.backToList')}</Link>
        </Button>
      </div>
    </div>
  )
}

/** Explains why an inactive warehouse is still shown in the WMS. */
export function WmsInactiveWarehouseBanner() {
  const { t } = useI18n()
  const { warehouse } = useWmsWarehouse()
  if (!warehouse || warehouse.active !== false) return null
  return (
    <div className="flex items-start gap-2.5 border-b border-amber-500/20 bg-amber-500/[0.08] px-4 py-2 text-sm text-amber-900 dark:text-amber-100">
      <CircleSlash className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1">{t('wms.wh.inactiveBody', { name: warehouse.name })}</p>
      <Link to="/app/products/locations" className="shrink-0 font-medium underline-offset-2 hover:underline">
        {t('wms.wh.manage')}
      </Link>
    </div>
  )
}
