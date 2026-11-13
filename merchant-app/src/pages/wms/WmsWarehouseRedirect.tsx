import { useEffect, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { fetchWarehouses } from '@/lib/inventory-api'
import {
  isWmsWarehouse,
  pickDefaultWarehouseId,
  wmsDesignPath,
  wmsLiveMapPath,
  writeLastWarehouseId,
} from '@/lib/wms-warehouse'

/** Resolves `/app/wms/map` or `/app/wms/layout` to a concrete warehouse layout URL. */
export function WmsWarehouseRedirect({ mode }: { mode: 'live' | 'design' }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [params] = useSearchParams()
  const [to, setTo] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchWarehouses(token).then((list) => {
      if (cancelled) return
      const id = pickDefaultWarehouseId(list.filter(isWmsWarehouse))
      if (!id) {
        setMissing(true)
        return
      }
      writeLastWarehouseId(id)
      const base = mode === 'live' ? wmsLiveMapPath(id) : wmsDesignPath(id)
      const extra = params.toString()
      // Preserve non-mode query params if any
      const url = new URL(base, window.location.origin)
      params.forEach((v, k) => {
        if (k !== 'mode') url.searchParams.set(k, v)
      })
      setTo(url.pathname + url.search + (extra && !url.search ? `?${extra}` : ''))
    })
    return () => {
      cancelled = true
    }
  }, [token, mode, params])

  if (missing) {
    return (
      <div className="mx-auto max-w-md p-8 text-center text-sm text-neutral-600">
        {t('wms.st.noWarehouse')}
      </div>
    )
  }
  if (!to) {
    return <p className="p-6 text-sm text-neutral-500">{t('common.loading')}</p>
  }
  return <Navigate to={to} replace />
}
