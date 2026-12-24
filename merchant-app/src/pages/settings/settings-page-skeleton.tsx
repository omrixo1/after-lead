import { Skeleton, SkeletonForm, SkeletonTable, skeletonRootClass } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import { settingsReturnPath } from '@/lib/settings-return'
import { expectedSettingsNavRows, readSettingsNavShape } from '@/pages/settings/settings-nav-memory'
import { SettingsNavHeader, SettingsNavListSkeleton } from '@/pages/settings/settings-nav-shell'
import { settingsNavSx } from '@/pages/settings/settings-nav-sx'

const sectionClass =
  'grid grid-cols-1 gap-4 border-t border-[#e7e7e9] py-[22px] first:border-t-0 first:pt-1 min-[1024px]:grid-cols-[300px_minmax(0,1fr)] min-[1024px]:gap-8 dark:border-neutral-800'
const cardClass =
  'rounded-[12px] border border-[#e6e6e8] bg-white p-[18px] dark:border-neutral-700 dark:bg-neutral-950'

/**
 * Boot-time settings nav (before the app renders): the real header, filled with what this device
 * last showed, and one static bar per entry.
 */
export function SettingsNavSkeleton({ companyName, logo }: { companyName?: string; logo?: string | null }) {
  const { t } = useI18n()
  const last = readSettingsNavShape()
  return (
    <div className={settingsNavSx.panel} data-testid="settings-nav-skeleton">
      <SettingsNavHeader
        onBack={() => window.location.assign(settingsReturnPath())}
        inputProps={{ readOnly: true }}
        companyName={companyName || last?.companyName || t('settings.nav.companyAria')}
        domain={last?.domain}
        logo={logo || last?.logo}
      />
      <div className="mt-[12px] min-h-0 flex-1 overflow-hidden px-[16px]">
        <SettingsNavListSkeleton rows={expectedSettingsNavRows(null)} />
      </div>
    </div>
  )
}

function SettingsSectionSkeleton({
  variant,
}: {
  variant: 'inventory' | 'form' | 'team' | 'stages'
}) {
  return (
    <section className={sectionClass}>
      <div className="space-y-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton variant="line" className="w-full max-w-[240px]" />
        <Skeleton variant="line" className="w-5/6 max-w-[200px]" />
      </div>
      <div className={cardClass}>
        <div className="space-y-4">
          {variant === 'inventory' ? (
            <>
              <div className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-[#ececee] p-[3px] dark:bg-white/10">
                <Skeleton className="h-7 w-24 rounded-[8px] bg-white dark:bg-neutral-800" />
                <Skeleton className="h-7 w-20 rounded-[8px]" />
              </div>
              <Skeleton variant="line" className="w-64 max-w-full" />
            </>
          ) : variant === 'team' ? (
            <SkeletonTable rows={5} columns={2} columnWidths={['1fr', '120px']} />
          ) : (
            <SkeletonForm fields={4} />
          )}
        </div>
      </div>
    </section>
  )
}

/**
 * Skeleton des pages Réglages : même grille que SettingsSection (300 px + carte).
 */
export function SettingsPageSkeleton({
  variant = 'inventory',
  withHeader = true,
  withTabs = false,
  sections = 1,
}: {
  variant?: 'inventory' | 'form' | 'team' | 'stages'
  withHeader?: boolean
  withTabs?: boolean
  sections?: number
}) {
  const { t } = useI18n()
  return (
    <div
      className={`${skeletonRootClass} w-full pb-8`}
      aria-busy="true"
      aria-label={t('common.loading')}
    >
      {withHeader ? (
        <div className="space-y-1">
          <Skeleton className="h-7 w-40" />
          <Skeleton variant="line" className="w-72 max-w-full" />
        </div>
      ) : null}
      {withHeader && withTabs ? (
        <div className="mt-[18px] mb-[22px] inline-flex h-9 items-center gap-1 rounded-[10px] bg-[#ececee] p-[3px] dark:bg-white/10">
          <Skeleton className="h-7 w-24 rounded-[8px] bg-white dark:bg-neutral-800" />
          <Skeleton className="h-7 w-20 rounded-[8px]" />
          <Skeleton className="h-7 w-24 rounded-[8px]" />
        </div>
      ) : withHeader ? (
        <div className="mb-[22px]" />
      ) : null}

      {variant === 'stages' ? (
        <div aria-hidden>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="h-9 w-full max-w-sm rounded-[9px] border border-[#dcdcde]" />
            <div className="h-8 w-32 rounded-[8px] border border-[#dcdcde]" />
          </div>
          <Skeleton className="mb-3 h-5 w-80 max-w-full" />
          <div className={cardClass}>
            {[3, 3, 2, 3, 3].map((rows, g) => (
              <div key={g}>
                <div className="border-b border-[#e7e7e9] px-3 py-2">
                  <Skeleton className="h-3 w-24" />
                </div>
                {Array.from({ length: rows }).map((_, r) => (
                  <div key={r} className="flex items-center gap-3 border-b border-neutral-100 px-3 py-2.5 dark:border-neutral-800">
                    <Skeleton className="size-4 rounded" />
                    <Skeleton className="size-3.5 rounded" />
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="ms-auto h-4 w-24" />
                    <Skeleton className="h-5 w-9 rounded-full" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col">
          {Array.from({ length: sections }).map((_, s) => (
            <SettingsSectionSkeleton key={s} variant={variant} />
          ))}
        </div>
      )}
    </div>
  )
}
