import { useI18n } from '@/lib/i18n'

import { HrPageChrome, HrPhasePlaceholder } from '@/pages/hr/hr-ui'

export function HrPresencePage() {
  const { t } = useI18n()

  return (
    <HrPageChrome title={t('hr.presence.title')} subtitle={t('hr.presence.subtitle')}>
      <HrPhasePlaceholder
        phaseLabel={t('hr.presence.phase')}
        title={t('hr.presence.placeholderTitle')}
        body={t('hr.presence.placeholderBody')}
      />
    </HrPageChrome>
  )
}