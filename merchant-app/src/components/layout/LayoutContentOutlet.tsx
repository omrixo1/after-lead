import { Suspense, useEffect, useRef, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { MotionPage } from '@afterlead/ui'

/**
 * Layout-owned content swap: keeps the layout chrome mounted and only Suspense-falls
 * back the content area. Cross-fade is keyed on the child route (120 ms).
 * Shell-level MotionPage keeps a section-stable routeKey; this one animates only the
 * inner content when the child route commits (transitions keep the previous page while
 * the lazy chunk loads — skeleton only on first visit).
 *
 * Settings: 50 ms opacity fade; a pathname already shown this session is instant.
 */
export function LayoutContentOutlet({
  fallback,
  className,
  outletContext,
  fade,
}: {
  /** Content-area skeleton only — never the layout chrome / left menu / tabs. */
  fallback: ReactNode
  className?: string
  outletContext?: unknown
  fade?: 'settings'
}) {
  const location = useLocation()
  const seen = useRef(new Set<string>())
  const instant = fade === 'settings' && seen.current.has(location.pathname)
  useEffect(() => {
    seen.current.add(location.pathname)
  }, [location.pathname])
  // Pathname only: ?tab= switches must not remount the workspace (UrlTabs own the swap).
  return (
    <Suspense fallback={<div data-testid="layout-content-skeleton">{fallback}</div>}>
      {fade === 'settings' ? (
        <div
          key={location.pathname}
          className={instant ? className : ['settings-content-fade', className].filter(Boolean).join(' ')}
          data-layout-content=""
        >
          <Outlet context={outletContext} />
        </div>
      ) : (
        <MotionPage
          routeKey={location.pathname}
          className={className}
          data-layout-content=""
        >
          <Outlet context={outletContext} />
        </MotionPage>
      )}
    </Suspense>
  )
}
