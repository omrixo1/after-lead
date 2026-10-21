import { useEffect, useState } from 'react'
import { Truck } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { fetchShipperAccount, type ShipperAccount } from '@/lib/shipper-api'
import { CarrierStageMappingSection } from '@/pages/apps/CarrierStageMappingSection'
import { SettingsPageSkeleton, SettingsReadonlyBanner, sx } from '@/pages/settings/settings-ui'

/**
 * « Étapes transporteurs » : correspondance statut transporteur → étape
 * marchande. Le bloc « par défaut » vaut pour toutes les sociétés ; le bloc
 * Shipper s’ajoute quand le compte est connecté.
 */
export function SettingsCarrierStagesPage() {
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const [account, setAccount] = useState<ShipperAccount | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchShipperAccount(token)
      .then((data) => {
        if (!cancelled) setAccount(data)
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  if (loading) return <SettingsPageSkeleton variant="form" />
  if (!token) return null

  const connected = Boolean(account?.connected && account?.accountId)

  return (
    <div>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      {!connected ? (
        <div className={sx.card}>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-300">
              <Truck className="size-4.5" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                Aucun transporteur connecté
              </h2>
              <p className="mt-1 max-w-xl text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
                Connectez Shipper dans Applications pour recevoir les statuts de livraison. Vous
                pouvez déjà régler ci-dessous l’étape par défaut que chaque statut fera rejoindre
                aux commandes.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <CarrierStageMappingSection
        token={token}
        accountId={connected ? account!.accountId! : null}
        accountLabel="Shipper"
        canManage={canManage}
      />
    </div>
  )
}
