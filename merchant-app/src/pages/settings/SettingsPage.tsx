import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { SETTINGS_CONTENT_MAX_W, SETTINGS_SCROLL_PAD } from '@/lib/page-layout'
import { prefetchAllSettingsChunks } from '@/lib/route-prefetch'
import { cn } from '@/lib/utils'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'
import { useSettingsSectionHighlight } from '@/pages/settings/use-settings-section-highlight'

/** Persistent Réglages layout: content only. The settings nav lives in the shell slot. */
export function SettingsLayout() {
  const location = useLocation()
  useSettingsSectionHighlight()

  useEffect(() => {
    let cancelled = false
    const run = () => {
      if (!cancelled) prefetchAllSettingsChunks()
    }
    const w = window as Window &
      typeof globalThis & {
        requestIdleCallback?: (cb: IdleRequestCallback) => number
        cancelIdleCallback?: (id: number) => void
      }
    if (typeof w.requestIdleCallback === 'function' && typeof w.cancelIdleCallback === 'function') {
      const id = w.requestIdleCallback(run)
      return () => {
        cancelled = true
        w.cancelIdleCallback?.(id)
      }
    }
    const id = globalThis.setTimeout(run, 200)
    return () => {
      cancelled = true
      globalThis.clearTimeout(id)
    }
  }, [])

  if (location.pathname === '/app/settings' || location.pathname === '/app/settings/') {
    return <Navigate to="/app/settings/compte" replace />
  }

  return (
    <SettingsDirtyProvider>
      <div
        data-page-scroll=""
        className={cn('h-full min-h-0 overflow-y-auto overflow-x-hidden', SETTINGS_SCROLL_PAD)}
      >
        <div className={cn('mx-auto flex min-h-full w-full flex-col', SETTINGS_CONTENT_MAX_W)}>
          <LayoutContentOutlet fade="settings" fallback={<SettingsPageSkeleton variant="form" withTabs />} />
        </div>
      </div>
    </SettingsDirtyProvider>
  )
}
