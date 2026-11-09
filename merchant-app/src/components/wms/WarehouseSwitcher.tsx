import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { fetchWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import { pickDefaultWarehouseId, writeLastWarehouseId } from '@/lib/wms-warehouse'
import { cn } from '@/lib/utils'

type Props = {
  className?: string
  /** When path includes a warehouse id, keep switcher in sync and navigate on change. */
  onNavigate?: (warehouseId: string) => void
}

export function WarehouseSwitcher({ className, onNavigate }: Props) {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState<WarehouseRow[]>([])
  const [value, setValue] = useState('')

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchWarehouses(token).then((list) => {
      if (cancelled) return
      const internal = list.filter(
        (w) => (!w.kind || w.kind === 'WAREHOUSE') && !w.archivedAt,
      )
      setRows(internal)
      const id = pickDefaultWarehouseId(internal)
      if (id) {
        setValue(id)
        writeLastWarehouseId(id)
      }
    })
    return () => {
      cancelled = true
    }
  }, [token])

  if (rows.length <= 1) {
    return rows[0] ? (
      <p className={cn('truncate px-2 py-1 text-[11px] text-neutral-500', className)}>
        {rows[0].name}
      </p>
    ) : null
  }

  return (
    <label className={cn('block px-1 pb-1', className)}>
      <span className="sr-only">Warehouse</span>
      <select
        className="h-8 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-bg)] px-2 text-[12px] text-[var(--settings-label)]"
        value={value}
        onChange={(e) => {
          const id = e.target.value
          setValue(id)
          writeLastWarehouseId(id)
          if (onNavigate) onNavigate(id)
          else {
            const path = window.location.pathname
            const m = path.match(/\/app\/wms\/warehouses\/([^/]+)/)
            if (m) {
              navigate(path.replace(m[1]!, id) + window.location.search)
            }
          }
        }}
      >
        {rows.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </label>
  )
}
