import { Banner } from '@/components/ui/banner'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { HR_USE_MOCK } from '@/lib/hr-features'
import { useI18n } from '@/lib/i18n'
import { PAGE_GUTTER_X } from '@/lib/page-layout'
import { cn } from '@/lib/utils'
import { HrPerformancePanel } from '@/pages/hr/HrPerformancePanel'
import { HrStaffPanel } from '@/pages/hr/HrStaffPanel'
import { HrTasksPanel } from '@/pages/hr/HrTasksPanel'

const TABS = [
  { id: 'staff', labelKey: 'hr.tab.staff' as const },
  { id: 'performance', labelKey: 'hr.tab.performance' as const },
  { id: 'tasks', labelKey: 'hr.tab.tasks' as const },
] as const

/** RH & Employés — mock adapter until VITE_HR_API_LIVE (no DB writes in mock). */
export function HrPage() {
  const { t } = useI18n()
  const tabs = TABS.map((tab) => ({ id: tab.id, label: t(tab.labelKey) }))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-1">
      <div className={cn('shrink-0 space-y-3', PAGE_GUTTER_X, 'pt-4')}>
        <div>
          <h1 className="text-heading-lg text-content">{t('hr.title')}</h1>
          <p className="mt-0.5 text-body-sm text-content-secondary">{t('hr.subtitle')}</p>
        </div>
        {HR_USE_MOCK ? <Banner tone="info" title={t('hr.mockBanner')} /> : null}
      </div>
      <div className="flex min-h-0 w-full flex-1 flex-col pt-3">
        <UrlTabs tabs={tabs} className="min-h-0 flex-1 gap-3" barClassName={PAGE_GUTTER_X}>
          {(tab) => (
            <div className={cn('min-h-0 flex-1 overflow-y-auto pb-6', PAGE_GUTTER_X)}>
              {tab === 'performance' ? (
                <HrPerformancePanel />
              ) : tab === 'tasks' ? (
                <HrTasksPanel />
              ) : (
                <HrStaffPanel />
              )}
            </div>
          )}
        </UrlTabs>
      </div>
    </div>
  )
}
