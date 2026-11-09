import { NavLink, Outlet } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

const TABS = [
  { to: '/app/settings/canaux', label: 'Boutiques', end: true },
  { to: '/app/settings/canaux/canaux-vente', label: 'Canaux de vente', end: false },
] as const

/** Groupe « Canaux » : Boutiques (marques) · Canaux de vente. */
export function ChannelsGroupLayout() {
  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Canaux"
        description="Vos boutiques (marques) et les canaux qui vous apportent des commandes : Shopify, WooCommerce, manuel…"
      />
      <div
        role="tablist"
        aria-label="Canaux"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-neutral-200 dark:border-neutral-700"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            role="tab"
            className={({ isActive }) =>
              cn(
                '-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-[13.5px] font-medium transition-colors',
                isActive
                  ? 'border-primary text-neutral-900 dark:text-neutral-50'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </div>
      <Outlet />
    </div>
  )
}
