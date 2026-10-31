import { useEffect, useState } from 'react'

import { getApiFetchBase } from '@/lib/api-base'

/**
 * Bannière rouge en local quand la DB backend n’est pas localhost
 * (VITE_REMOTE_DB=true ou /health.remoteDb).
 */
export function RemoteDbBanner() {
  const [show, setShow] = useState(
    () => (import.meta.env.VITE_REMOTE_DB as string | undefined)?.trim() === 'true',
  )

  useEffect(() => {
    if (!import.meta.env.DEV) return
    if (show) return
    let cancelled = false
    void fetch(`${getApiFetchBase()}/health`)
      .then((r) => r.json())
      .then((j: { remoteDb?: boolean }) => {
        if (!cancelled && j?.remoteDb) setShow(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [show])

  if (!import.meta.env.DEV || !show) return null

  return (
    <div
      role="status"
      className="sticky top-0 z-[100] border-b border-red-700 bg-red-600 px-3 py-1.5 text-center text-[13px] font-semibold tracking-wide text-white"
    >
      Connecté à la base PRODUCTION
    </div>
  )
}
