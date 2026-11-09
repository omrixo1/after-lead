import { Outlet } from 'react-router-dom'

import { useI18n } from '@/lib/i18n'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

/** Groupe « Workflow des commandes » : Étapes · Règles de stock · Transporteurs · Création. */
export function WorkflowGroupLayout() {
  const { t } = useI18n()
  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.nav.workflow')}
        description={t('settings.workflowGroup.desc')}
      />
      {/* Sous-navigation : barre latérale Réglages (arborescence desktop,
          pastilles mobiles) — plus d’onglets en double ici. */}
      <Outlet />
    </div>
  )
}
