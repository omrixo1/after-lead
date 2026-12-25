import { ChevronLeft, Search } from 'lucide-react'
import type { CSSProperties, InputHTMLAttributes, Ref } from 'react'
import { NavLink } from 'react-router-dom'

import { initialsOf, Input } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { settingsNavSx } from '@/pages/settings/settings-nav-sx'

/** Back button, search field and company card: needs no fetched data, so it is never a skeleton. */
export function SettingsNavHeader({
  onBack,
  inputRef,
  inputProps,
  companyName,
  domain,
  logo,
  companyTo,
}: {
  onBack: () => void
  inputRef?: Ref<HTMLInputElement>
  inputProps?: InputHTMLAttributes<HTMLInputElement>
  companyName: string
  domain?: string
  logo?: string | null
  /** Omitted on the boot screen, which renders outside the router. */
  companyTo?: string
}) {
  const { t } = useI18n()
  const company = (
    <>
      {logo ? (
        <img src={logo} alt="" className="size-8 shrink-0 rounded-[8px] object-cover" />
      ) : (
        <span className={settingsNavSx.avatar}>{initialsOf(companyName)}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className={settingsNavSx.companyName}>{companyName}</span>
        {domain ? (
          <span className={settingsNavSx.companyDomain} data-testid="settings-company-domain">
            {domain}
          </span>
        ) : null}
      </span>
    </>
  )
  return (
    <div className="settings-nav-stagger flex flex-col gap-[8px] px-[16px]" style={{ '--i': 0 } as CSSProperties}>
      <button type="button" aria-label={t('settings.nav.backAria')} onClick={onBack} className={settingsNavSx.back}>
        <ChevronLeft className={cn(settingsNavSx.icon, 'rtl:rotate-180')} strokeWidth={1.75} aria-hidden />
        <span>{t('settings.nav.back')}</span>
      </button>
      <label className="relative block">
        <Search className={settingsNavSx.searchIcon} strokeWidth={1.75} aria-hidden />
        <Input
          ref={inputRef}
          placeholder={t('settings.nav.search')}
          aria-label={t('settings.nav.search')}
          className={cn(settingsNavSx.search, '[&::-webkit-search-cancel-button]:hidden')}
          {...inputProps}
          type="search"
          name="settings-search"
          autoComplete="off"
        />
      </label>
      {companyTo ? (
        <NavLink to={companyTo} aria-label={t('settings.nav.companyAria')} className={settingsNavSx.company}>
          {company}
        </NavLink>
      ) : (
        <div className={settingsNavSx.company}>{company}</div>
      )}
    </div>
  )
}

/** One static bar per real entry, on the same 28px row / 2px gap grid as the live list. */
export function SettingsNavListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-[2px]" aria-hidden data-testid="settings-nav-list-skeleton">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={settingsNavSx.skeletonRow} data-testid="settings-nav-skeleton-row">
          <span className="size-4 shrink-0" />
          <span className={settingsNavSx.skeletonBar} />
        </div>
      ))}
    </div>
  )
}
