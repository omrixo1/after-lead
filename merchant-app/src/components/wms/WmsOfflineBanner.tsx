import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { apiFetch } from '@/lib/api'
import { flushWmsOfflineQueue, loadWmsOfflineQueue } from '@/lib/wms-offline-queue'
import { useI18n } from '@/lib/i18n'

/** Bannière « Hors ligne » + flush de la file scan à la reconnexion. */
export function WmsOfflineBanner() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [pending, setPending] = useState(0)

  const scope =
    user?.tenantId && user?.id ? { tenantId: user.tenantId, userId: user.id } : null

  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine)
      if (!scope) {
        setPending(0)
        return
      }
      void loadWmsOfflineQueue(scope).then((q) => setPending(q.length))
    }
    sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [scope?.tenantId, scope?.userId])

  useEffect(() => {
    if (!online || !token || !scope || pending === 0) return
    void flushWmsOfflineQueue(token, (path, body) =>
      apiFetch(path, { method: 'POST', token, body: JSON.stringify(body) }),
      scope,
    ).then((r) => setPending(r.remaining))
  }, [online, token, scope, pending])

  if (online && pending === 0) return null

  return (
    <div className="mb-3 flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
      <WifiOff className="size-4 shrink-0" />
      <span>
        {!online
          ? t('wms.offline.banner')
          : t('wms.offline.flushing', { count: pending })}
      </span>
    </div>
  )
}