import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Truck } from 'lucide-react'

import { Button } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { fetchCarrierAccounts } from '@/lib/shipping-api'
import { fetchShipperAccount } from '@/lib/shipper-api'
import {
  CarrierStageMappingSection,
  type CarrierMappingAccount,
} from '@/pages/apps/CarrierStageMappingSection'
import { SettingsPageSkeleton, SettingsReadonlyBanner, sx } from '@/pages/settings/settings-ui'

/**
 * « Étapes transporteurs » : correspondance statut transporteur → étape
 * marchande. Bloc « Par défaut pour tous les transporteurs », puis un bloc
 * repliable par compte connecté (transporteur ou centre de fulfillment).
 * Aucun compte connecté : état vide neutre, renvoi vers les intégrations.
 */
export function SettingsCarrierStagesPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const canManage = canManageApps(user)
  const [accounts, setAccounts] = useState<CarrierMappingAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void Promise.allSettled([fetchCarrierAccounts(token), fetchShipperAccount(token)])
      .then(([carriers, shipper]) => {
        if (cancelled) return
        const next: CarrierMappingAccount[] = []
        if (carriers.status === 'fulfilled') {
          for (const account of carriers.value.items) {
            if (!account.active || !account.hasCredentials || account.carrierKey === 'internal') {
              continue
            }
            next.push({
              id: account.id,
              label: account.name?.trim() || account.displayName,
            })
          }
        }
        if (shipper.status === 'fulfilled' && shipper.value.connected && shipper.value.accountId) {
          next.push({ id: shipper.value.accountId, label: 'Shipper' })
        }
        setAccounts(next)
        if (carriers.status === 'rejected' && shipper.status === 'rejected') {
          setError(
            carriers.reason instanceof Error ? carriers.reason.message : t('common.error'),
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, t])

  if (loading) return <SettingsPageSkeleton variant="form" />
  if (!token) return null

  return (
    <div>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      {accounts.length === 0 ? (
        <div className={sx.card}>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-300">
              <Truck className="size-4.5" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                {t('settings.carrierStages.noCarrier')}
              </h2>
              <p className="mt-1 max-w-xl text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
                {t('settings.carrierStages.noCarrierHelp')}
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-3"
                onClick={() => navigate('/app/settings/integrations')}
              >
                {t('settings.carrierStages.viewIntegrations')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <CarrierStageMappingSection token={token} accounts={accounts} canManage={canManage} />
      )}
    </div>
  )
}
