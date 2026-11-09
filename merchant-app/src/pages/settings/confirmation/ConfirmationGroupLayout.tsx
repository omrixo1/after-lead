import { Outlet } from 'react-router-dom'

import { useI18n } from '@/lib/i18n'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

/** Groupe « Confirmation » : Horaires · File · Résultats · Priorisation · Points. */
export function ConfirmationGroupLayout() {
  const { t } = useI18n()
  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.nav.confirmation')}
        description={t('settings.confirmationGroup.desc')}
      />
      {/* Sous-navigation : barre latérale Réglages (arborescence desktop,
          pastilles mobiles) — plus d’onglets en double ici. */}
      <Outlet />
    </div>
  )
}
