import { Link } from 'react-router-dom'
import { Truck } from 'lucide-react'

import { Banner } from '@/components/ui/banner'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { usableLivreurs, useLivreursQuery } from '@/lib/livreur'

/** Shown on Préparation / Expédition when the workspace has no active livreur. */
export function NoActiveCarrierBanner() {
  const { token } = useAuth()
  const { t } = useI18n()
  const q = useLivreursQuery(token)
  const none = Boolean(q.data && usableLivreurs(q.data.items).length === 0)
  if (!none) return null
  return (
    <Banner
      tone="warning"
      icon={Truck}
      title={t('livreur.noActive')}
      actions={
        <Link to="/app/settings/livraison" className="text-body-sm underline-offset-2 hover:underline">
          {t('livreur.settings.title')}
        </Link>
      }
    />
  )
}
