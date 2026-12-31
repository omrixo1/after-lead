import { Skeleton, SkeletonBar, SkeletonForm, SkeletonTable, skeletonRootClass } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import { settingsReturnPath } from '@/lib/settings-return'
import { expectedSettingsNavRows, readSettingsNavShape } from '@/pages/settings/settings-nav-memory'
import { SettingsNavHeader, SettingsNavListSkeleton } from '@/pages/settings/settings-nav-shell'
import { settingsNavSx } from '@/pages/settings/settings-nav-sx'

const cardClass =
  'min-w-0 overflow-hidden rounded-[12px] border border-[#e6e6e8] bg-white dark:border-neutral-700 dark:bg-neutral-950'
const cardHead = 'border-b border-[#f0f0f2] px-[18px] py-[14px] dark:border-neutral-800'
const cardBody = 'px-[18px] py-4'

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
  span = '2',
}: {
  variant: 'inventory' | 'form' | 'team' | 'stages'
  span?: '1' | '2'
}) {
  return (
    <section className={`${cardClass}${span === '2' ? ' min-[1200px]:col-span-2' : ''}`}>
      <div className={cardHead}>
        <Skeleton className="h-4 w-36" />
        <Skeleton variant="line" className="mt-1.5 w-56 max-w-full" />
      </div>
      <div className={cardBody}>
        {variant === 'inventory' ? (
          <div className="space-y-4">
            <div className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-[#ececee] p-[3px] dark:bg-white/10">
              <Skeleton className="h-7 w-24 rounded-[8px] bg-white dark:bg-neutral-800" />
              <Skeleton className="h-7 w-20 rounded-[8px]" />
            </div>
            <Skeleton variant="line" className="w-64 max-w-full" />
          </div>
        ) : variant === 'team' ? (
          <SkeletonTable rows={5} columns={4} columnWidths={['1fr', '120px', '140px', '120px']} />
        ) : (
          <SkeletonForm fields={4} />
        )}
      </div>
    </section>
  )
}

export function SettingsTeamCardsSkeleton() {
  const { t } = useI18n()
  return (
    <div className={`${skeletonRootClass} grid gap-3 sm:grid-cols-2`} aria-busy="true" aria-label={t('common.loading')}>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className={`${cardClass} p-4`}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBar className="h-4 w-36" />
              <SkeletonBar className="h-3 w-24" />
            </div>
            <SkeletonBar className="h-7 w-16 rounded-full" />
          </div>
          <div className="mt-3 flex gap-1">
            <SkeletonBar className="h-5 w-16 rounded-full" />
            <SkeletonBar className="h-5 w-20 rounded-full" />
            <SkeletonBar className="h-5 w-14 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function SettingsTeamEditorSkeleton() {
  const { t } = useI18n()
  return (
    <div className={`${skeletonRootClass} relative flex min-h-0 flex-1 flex-col pb-24`} aria-busy="true" aria-label={t('common.loading')}>
      <SkeletonBar className="mb-4 h-4 w-64" />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <div className={`${cardClass} flex items-center gap-4 p-5`}>
            <SkeletonBar className="size-11 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBar className="h-5 w-48" />
              <SkeletonBar className="h-3 w-72 max-w-full" />
            </div>
            <SkeletonBar className="h-8 w-28" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className={`${cardClass} space-y-2 p-3`}>
                <SkeletonBar className="h-4 w-32" />
                <SkeletonBar className="h-3 w-40 max-w-full" />
              </div>
            ))}
          </div>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={`${cardClass} flex items-center gap-3 px-4 py-3`}>
              <SkeletonBar className="size-7 rounded-lg" />
              <SkeletonBar className="h-4 w-28" />
              <SkeletonBar className="ms-auto h-8 w-48" />
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <div className={`${cardClass} space-y-2`}>
            <SkeletonBar className="h-4 w-32" />
            {Array.from({ length: 8 }).map((_, i) => (
              <SkeletonBar key={i} className="h-3 w-full" />
            ))}
          </div>
          <div className={`${cardClass} space-y-2`}>
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-3 w-full" />
            <SkeletonBar className="h-3 w-5/6" />
            <SkeletonBar className="h-3 w-4/6" />
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Skeleton des pages Réglages : même grille cartes v3 (2 colonnes ≥1200 px).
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
        <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Skeleton className="h-7 w-40" />
            <Skeleton variant="line" className="w-72 max-w-full" />
          </div>
          {withTabs ? (
            <div className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-[#ececee] p-[3px] dark:bg-white/10">
              <Skeleton className="h-7 w-24 rounded-[8px] bg-white dark:bg-neutral-800" />
              <Skeleton className="h-7 w-20 rounded-[8px]" />
              <Skeleton className="h-7 w-24 rounded-[8px]" />
            </div>
          ) : null}
        </div>
      ) : null}

      {variant === 'stages' ? (
        <div aria-hidden>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="h-9 w-full max-w-sm rounded-[9px] border border-[#dcdcde]" />
            <div className="h-8 w-32 rounded-[8px] border border-[#dcdcde]" />
          </div>
          <Skeleton className="mb-3 h-5 w-80 max-w-full" />
          <div className={cardClass}>
            <div className={cardHead}>
              <Skeleton className="h-4 w-36" />
            </div>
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
        <div className="grid grid-cols-1 items-start gap-4 min-[1200px]:grid-cols-2">
          {sections <= 1 ? (
            <SettingsSectionSkeleton variant={variant} span="2" />
          ) : (
            <>
              <SettingsSectionSkeleton variant={variant} span="2" />
              {Array.from({ length: Math.max(0, sections - 1) }).map((_, s) => (
                <SettingsSectionSkeleton
                  key={s}
                  variant={variant}
                  span={sections - 1 === 1 || s === sections - 2 ? '2' : '1'}
                />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
