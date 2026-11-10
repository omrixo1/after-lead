import { useId } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { motion } from 'motion/react'
import { MOTION_SPRING, useMotionEnabled } from '@afterlead/ui'

import { cn } from '@/lib/utils'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

const TABS = [
  { to: '/app/settings/canaux', label: 'Boutiques', end: true },
  { to: '/app/settings/canaux/canaux-vente', label: 'Canaux de vente', end: false },
] as const

/** Groupe « Canaux » : Boutiques (marques) · Canaux de vente. */
export function ChannelsGroupLayout() {
  const indicatorId = useId()
  const motionEnabled = useMotionEnabled()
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
                'relative shrink-0 whitespace-nowrap px-3 py-2 text-[13.5px] font-medium transition-colors',
                isActive
                  ? 'text-neutral-900 dark:text-neutral-50'
                  : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <motion.span
                    layoutId={indicatorId}
                    aria-hidden
                    className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary"
                    transition={motionEnabled ? MOTION_SPRING.snappy : { duration: 0 }}
                  />
                ) : null}
                {tab.label}
              </>
            )}
          </NavLink>
        ))}
      </div>
      <Outlet />
    </div>
  )
}
