import { Link } from 'react-router-dom'

import { useI18n } from '@/lib/i18n'

const SETTINGS_MODE_HREF = '/app/settings/inventaire/entrepot'

/** À étiqueter header: muted mode line with a link to the reservation-mode setting. */
export function ParcelModeHeaderMeta() {
  const { t } = useI18n()
  return (
    <span className="text-body-sm text-content-tertiary">
      {t('parcelMode.chip')}
      {t('parcelMode.headerSep')}
      <Link to={SETTINGS_MODE_HREF} className="underline-offset-2 hover:underline">
        {t('parcelMode.change')}
      </Link>
    </span>
  )
}
