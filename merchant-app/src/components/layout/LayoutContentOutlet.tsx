import { Suspense, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { MotionPage } from '@afterlead/ui'

/**
 * Layout-owned content swap: keeps the layout chrome mounted and only Suspense-falls
 * back the content area. Cross-fade is keyed on the child route (120 ms).
 * Shell-level MotionPage keeps a section-stable routeKey; this one animates only the
 * inner content when the child route commits (transitions keep the previous page while
 * the lazy chunk loads — skeleton only on first visit).
 */
export function LayoutContentOutlet({
  fallback,
  className,
  outletContext,
}: {
  /** Content-area skeleton only — never the layout chrome / left menu / tabs. */
  fallback: ReactNode
  className?: string
  outletContext?: unknown
}) {
  const location = useLocation()
  // Pathname only: ?tab= switches must not remount the workspace (UrlTabs own the swap).
  return (
    <Suspense fallback={<div data-testid="layout-content-skeleton">{fallback}</div>}>
      <MotionPage
        routeKey={location.pathname}
        className={className}
        data-layout-content=""
      >
        <Outlet context={outletContext} />
      </MotionPage>
    </Suspense>
  )
}
