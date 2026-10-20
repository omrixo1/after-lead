import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import {
  SettingsField,
  SettingsPageHeader,
  SettingsSection,
  sx,
} from '@/pages/settings/settings-ui'

export function SettingsProfilePage() {
  const { t } = useI18n()
  const { user } = useAuth()

  return (
    <div className={sx.page}>
      <SettingsPageHeader title={t('settings.nav.account')} description={t('settings.hint.profile')} />

      <SettingsSection
        title="Identité"
        description="Informations de votre compte After Lead."
      >
        <div className="grid gap-x-3 md:grid-cols-2 xl:grid-cols-3">
        <SettingsField label={t('settings.name')}>
          <div className="text-[14px] font-medium text-[var(--settings-title,#171717)]">
            {user?.fullName || '—'}
          </div>
        </SettingsField>
        <SettingsField label={t('settings.email')}>
          <div className="text-[14px] font-medium text-[var(--settings-title,#171717)]">
            {user?.email || '—'}
          </div>
        </SettingsField>
        <SettingsField label={t('settings.status')}>
          <div className="text-[14px] font-medium text-[var(--settings-title,#171717)]">
            {user?.status || '—'}
          </div>
        </SettingsField>
        </div>
      </SettingsSection>
    </div>
  )
}
