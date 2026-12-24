// @vitest-environment happy-dom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  useLocation,
  type RouteObject,
} from 'react-router-dom'
import { ConfirmProvider } from '@afterlead/ui'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBugReport } from '@/components/bug-report/bug-report-context'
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
  bootstrapping: false,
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
  applySession: () => undefined,
}

/** Shell stand-in: consumes useBugReport like the real shell's bug-report menu row. */
function BugReportProbe() {
  const { openBugReport } = useBugReport()
  return <button type="button" aria-label="bug-report-probe" onClick={() => openBugReport()} />
}

function Shell() {
  const { pathname, search } = useLocation()
  return (
    <div data-testid="settings-shell">
      <BugReportProbe />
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
        <ConfirmProvider>
          <BugReportProvider>
            <SidebarStateProvider value={{ collapsed: false, toggle: () => undefined }}>
              {children}
            </SidebarStateProvider>
          </BugReportProvider>
        </ConfirmProvider>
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
  it('lists the workflow leaves (transmission is hidden: release is manual only)', () => {
    expect(ROUTES).not.toContain('/app/settings/workflow/transmission')
    expect(ROUTES).toContain('/app/settings/workflow/creation')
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

/* ------------------------------------------------------------------------------------------------
 * REAL settings routes (the same route objects the app uses), with « Emplacements » on and off.
 * A crash anywhere (undefined import, hook misuse, bad prop) shows the route error screen.
 * ---------------------------------------------------------------------------------------------- */

function findRoute(routes: RouteObject[] | undefined, path: string): RouteObject | null {
  for (const r of routes ?? []) {
    if (r.path === path) return r
    const hit = findRoute(r.children, path)
    if (hit) return hit
  }
  return null
}

/** Every static (param-free) URL under a route: parents with an index, plus every child path. */
function staticPaths(route: RouteObject, prefix: string): string[] {
  const here = route.path ? `${prefix}/${route.path}`.replace(/\/+/g, '/') : prefix
  if (here.includes(':') || here.includes('*')) return []
  const out = route.path || route.index ? [here] : []
  for (const child of route.children ?? []) out.push(...staticPaths(child, here))
  return out
}

function inventorySettings(wmsEnabled: boolean) {
  return {
    stockSourceMode: 'LOCAL',
    reservationMode: 'SHELF',
    wmsEnabled,
    wmsPackVerify: false,
    wmsWavePicking: false,
    wmsIssueRule: 'FIFO',
    allowConfirmUnmapped: false,
    defaultReorderPoint: 0,
    lowStockNotify: false,
    qcAlertHours: 48,
    warehouseSelectionMode: 'DEFAULT',
    warehouseReleaseMode: 'MANUAL',
    warehouseReleaseTimes: [],
    stockRules: 'STANDARD',
    manualOrderShippingFee: 7,
    reservationModeJob: null,
  }
}

function stubFetch(wmsEnabled: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0]!
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
      if (path.endsWith('/inventory/settings')) return json(200, inventorySettings(wmsEnabled))
      if (path.endsWith('/team/my-access')) return json(200, { isAdmin: true, permissions: [], viewAssignedOnly: false })
      // Everything else: the API has nothing to say — pages must show their empty / error state, not crash.
      return json(404, { message: 'not found' })
    }),
  )
}

async function loadSettingsRoute(): Promise<RouteObject> {
  const { appRoutes } = await import('@/router')
  const route = findRoute(appRoutes, 'settings')
  if (!route) throw new Error('settings route not found in appRoutes')
  return route
}

const INVENTORY_PATHS = [
  '/app/settings/inventaire/source',
  '/app/settings/inventaire/regles-stock',
  '/app/settings/inventaire/alertes',
  '/app/settings/inventaire/entrepot',
  '/app/settings/inventaire/codes-emplacements',
  '/app/settings/inventaire/entrepots',
]

describe('settings routes smoke — the real route tree, WMS on and off', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('discovers the real settings routes (inventory hub included)', async () => {
    const route = await loadSettingsRoute()
    const paths = staticPaths(route, '/app')
    for (const p of INVENTORY_PATHS) expect(paths).toContain(p)
    expect(paths.length).toBeGreaterThan(25)
  })

  for (const wmsEnabled of [true, false]) {
    it(`opens every settings route without crashing — WMS ${wmsEnabled ? 'on' : 'off'}`, async () => {
      stubFetch(wmsEnabled)
      const settingsRoute = await loadSettingsRoute()
      const paths = [...new Set([...staticPaths(settingsRoute, '/app'), ...ROUTES])]
      const failures: string[] = []

      for (const path of paths) {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        const router = createMemoryRouter(
          [
            {
              path: '/app',
              element: (
                <QueryClientProvider client={queryClient}>
                  <Providers>
                    <Outlet />
                  </Providers>
                </QueryClientProvider>
              ),
              children: [{ ...settingsRoute, path: 'settings' }],
            },
          ],
          { initialEntries: [path] },
        )
        const local = document.createElement('div')
        document.body.appendChild(local)
        const localRoot = createRoot(local)
        try {
          await act(async () => {
            localRoot.render(<RouterProvider router={router} />)
          })
          // Let lazy pages load and the first queries settle.
          for (let i = 0; i < 40; i += 1) {
            await act(async () => {
              await new Promise((r) => setTimeout(r, 50))
            })
            if (!local.querySelector('.animate-pulse')) break
          }
          const text = local.textContent ?? ''
          if (/Erreur inattendue|Unexpected error|is not defined|Cannot read|outside provider/i.test(text)) {
            failures.push(`${path}: ${text.slice(0, 160)}`)
          }
          // Locations off: the structure tabs are gone and their URLs land on the Warehouse tab.
          if (!wmsEnabled && path.startsWith('/app/settings/inventaire')) {
            expect(text).not.toContain('Codes des emplacements ')
            const tabs = [...local.querySelectorAll('[role="tab"]')].map((n) => n.textContent ?? '')
            expect(tabs.some((t) => /Entrepôts\/Zones/.test(t))).toBe(false)
            expect(tabs.some((t) => /Codes des emplacements/.test(t))).toBe(false)
          }
        } finally {
          await act(async () => localRoot.unmount())
          local.remove()
          queryClient.clear()
        }
      }
      expect(failures, failures.join('\n')).toEqual([])
    }, 180_000)
  }
})
