import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { peekScanToken, resolveScan } from '@/lib/scan-api'

/** /s/:token — téléphone → login si besoin → écran adapté. */
export function ScanRedirectPage() {
  const { token: scanToken } = useParams<{ token: string }>()
  const { token, user } = useAuth()
  const navigate = useNavigate()
  const [message, setMessage] = useState('Résolution du QR…')
  const [cancelled, setCancelled] = useState(false)

  useEffect(() => {
    if (!scanToken) return
    let cancelledRun = false
    ;(async () => {
      if (!token || !user) {
        const peek = await peekScanToken(scanToken).catch(() => null)
        if (peek?.kind === 'cancelled') {
          setCancelled(true)
          setMessage(peek.message || 'ANNULÉE — ne pas livrer')
          return
        }
        const returnTo = `/s/${scanToken}`
        navigate(`/login?returnTo=${encodeURIComponent(returnTo)}`, { replace: true })
        return
      }
      try {
        const res = await resolveScan(token, { raw: `/s/${scanToken}`, context: 'default' })
        if (cancelledRun) return
        if (res.kind === 'cancelled') {
          setCancelled(true)
          setMessage(res.message || 'ANNULÉE — ne pas livrer')
          return
        }
        if (res.kind === 'manifest' && res.manifestId) {
          navigate(`/app/orders/manifests?manifest=${res.manifestId}`, { replace: true })
          return
        }
        if (res.kind === 'lot' && res.lotId) {
          navigate(`/app/orders/lots?lot=${res.lotId}`, { replace: true })
          return
        }
        if (res.kind === 'order' && res.orderId) {
          navigate(`/app/orders?order=${res.orderId}`, { replace: true })
          return
        }
        setMessage(res.message || 'QR introuvable')
      } catch (e) {
        setMessage(e instanceof Error ? e.message : 'Erreur')
      }
    })()
    return () => {
      cancelledRun = true
    }
  }, [navigate, scanToken, token, user])

  if (cancelled) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-red-600 p-6 text-center text-white">
        <div>
          <p className="text-2xl font-bold tracking-wide">ANNULÉE</p>
          <p className="mt-2 text-lg">ne pas livrer</p>
          <p className="mt-4 text-sm opacity-90">{message}</p>
          <Link to="/app/orders" className="mt-8 inline-block underline">
            Retour
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh items-center justify-center p-6 text-[14px] text-neutral-600">
      {message}
    </div>
  )
}
