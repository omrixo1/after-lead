// @vitest-environment happy-dom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BugReportNavButton } from '@/components/bug-report/BugReportNavButton'
import { BugReportProvider } from '@/components/bug-report/BugReportProvider'
import { SidebarStateProvider } from '@/components/layout/shell-frame'
import { TooltipProvider } from '@/components/ui/tooltip'
import { allSettingsLeafRoutes } from '@/pages/settings/settings-hub-tabs'

/**
 * Minimal auth stub so BugReportDialog (mounted by BugReportProvider) can call useAuth.
 * Kept inline to avoid pulling the real AuthProvider / network.
 */
import { AuthContext, type AuthContextValue } from '@/auth/auth-context'

const authStub: AuthContextValue = {
  token: 'test-token',
  user: {
    id: 'u1',
    email: 'demo@afterlead.test',
    fullName: 'Demo',
    tenantId: 't1',
    membershipRole: 'OWNER',
    isSuperAdmin: false,
    roles: [],
  },
  status: 'authenticated',
  login: async () => {
    throw new Error('not used')
  },
  loginTotp: async () => {
    throw new Error('not used')
  },
  register: async () => {
    throw new Error('not used')
  },
  logout: () => undefined,
  refreshUser: async () => undefined,
}

function Shell() {
  const { pathname, search } = useLocation()
  return (
    <div data-testid="settings-shell">
      <BugReportNavButton />
      <div data-testid="settings-path">
        {pathname}
        {search}
      </div>
      <Outlet />
    </div>
  )
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <AuthContext.Provider value={authStub}>
        <BugReportProvider>
          <SidebarStateProvider value={{ collapsed: false, toggle: () => undefined }}>
            {children}
          </SidebarStateProvider>
        </BugReportProvider>
      </AuthContext.Provider>
    </TooltipProvider>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const ROUTES = allSettingsLeafRoutes()

describe('settings routes smoke — open every leaf without crashing', () => {
  it('lists transmission and the other workflow leaves', () => {
    expect(ROUTES).toContain('/app/settings/workflow/transmission')
    expect(ROUTES.length).toBeGreaterThan(15)
  })

  it.each(ROUTES)('opens %s without useBugReport / route crash', async (path) => {
    const pathOnly = path.split('?')[0]!
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <Providers>
              <Shell />
            </Providers>
          ),
          children: [
            { path: '*', element: <div data-testid="settings-page">ok</div> },
          ],
        },
      ],
      { initialEntries: [path] },
    )

    await act(async () => {
      root.render(<RouterProvider router={router} />)
    })

    const text = host.textContent ?? ''
    expect(text).not.toMatch(/useBugReport outside provider/)
    expect(text).not.toMatch(/Erreur inattendue/)
    expect(text).not.toMatch(/Unexpected error/)
    expect(host.querySelector('[data-testid="settings-shell"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="settings-path"]')?.textContent).toBe(
      path.includes('?') ? path : pathOnly,
    )
    expect(host.querySelector('[aria-label], button')).not.toBeNull()
  })
})
