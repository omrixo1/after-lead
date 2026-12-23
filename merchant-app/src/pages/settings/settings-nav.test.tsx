// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  resetSettingsNavMountCount,
  SettingsNav,
  settingsNavMountCount,
} from '@/pages/settings/SettingsNav'
import { SettingsLayout } from '@/pages/settings/SettingsPage'

const authStub: AuthContextValue = {
  token: 'test-token',
  user: {
    id: 'u1',
    email: 'demo@afterlead.test',
    fullName: 'Demo',
    tenantId: 't1',
    tenantName: 'Vea',
    tenantSlug: 'vea',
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

function PathProbe() {
  const { pathname, hash } = useLocation()
  return (
    <div data-testid="path">
      {pathname}
      {hash}
    </div>
  )
}

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <AuthContext.Provider value={authStub}>{children}</AuthContext.Provider>
      </TooltipProvider>
    </QueryClientProvider>
  )
}

function StockRulesStub() {
  return (
    <section id="sell-without-stock">
      <h2>Vente sans stock</h2>
    </section>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  resetSettingsNavMountCount()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0]!
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
      if (path.endsWith('/team/my-access')) return json({ isAdmin: true, permissions: [], viewAssignedOnly: false })
      if (path.endsWith('/company')) return json({ tradeName: 'Vea', logo: null, website: null })
      if (path.endsWith('/users/me/account')) return json({ tenantName: 'Vea' })
      if (path.endsWith('/sales-channels/options')) {
        return json({
          boutiques: [{ id: 'b1', name: 'Vea', isDefault: true, shopDomain: 'vea.myshopify.com' }],
          channels: [],
        })
      }
      return json({})
    }),
  )
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-motion')
})

function settingsRouter(initial: string[]) {
  return createMemoryRouter(
    [
      {
        path: '/app',
        element: (
          <Providers>
            <PathProbe />
            <Outlet />
          </Providers>
        ),
        children: [
          { index: true, element: <div data-testid="home">home</div> },
          { path: 'orders', element: <div data-testid="orders">orders</div> },
          {
            path: 'settings',
            element: (
              <>
                <SettingsNav />
                <SettingsLayout />
              </>
            ),
            children: [
              { path: 'compte', element: <div>compte</div> },
              { path: 'entreprise', element: <div>entreprise</div> },
              { path: 'equipe', element: <div>equipe</div> },
              { path: 'workflow', element: <div>workflow</div> },
              { path: 'livraison', element: <div>livraison</div> },
              { path: 'inventaire/regles-stock', element: <StockRulesStub /> },
            ],
          },
        ],
      },
    ],
    { initialEntries: initial },
  )
}

async function renderRouter(router: ReturnType<typeof createMemoryRouter>) {
  await act(async () => {
    root.render(<RouterProvider router={router} />)
  })
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
  }
}

describe('settings nav — Shopify chrome', () => {
  it('does not remount the settings nav across 5 settings pages', async () => {
    const router = settingsRouter(['/app/settings/compte'])
    await renderRouter(router)
    const nav = host.querySelector('[data-testid="settings-nav"]')
    expect(nav).not.toBeNull()
    expect(settingsNavMountCount).toBe(1)
    expect(nav?.className).toContain('bg-[var(--sidebar)]')
    expect(nav?.querySelector('[data-testid="settings-company-domain"]')?.textContent).toBe(
      'vea.myshopify.com',
    )

    const pages = [
      '/app/settings/entreprise',
      '/app/settings/equipe',
      '/app/settings/workflow',
      '/app/settings/livraison',
      '/app/settings/inventaire/regles-stock',
    ]
    for (const path of pages) {
      await act(async () => {
        await router.navigate(path)
      })
      expect(host.querySelector('[data-testid="settings-nav"]')).toBe(nav)
    }
    expect(settingsNavMountCount).toBe(1)
  })

  it('back returns to the previous non-settings route', async () => {
    sessionStorage.setItem('erp_settings_return', '/app/orders')
    const router = settingsRouter(['/app/orders'])
    await renderRouter(router)
    await act(async () => {
      await router.navigate('/app/settings/compte')
    })
    const back = host.querySelector<HTMLButtonElement>('[aria-label="Retour depuis Réglages"]')
    expect(back).not.toBeNull()
    await act(async () => {
      back!.click()
    })
    expect(host.querySelector('[data-testid="path"]')?.textContent).toBe('/app/orders')
  })

  it('search finds « Vente sans stock » and scrolls to the section', async () => {
    const router = settingsRouter(['/app/settings/compte'])
    await renderRouter(router)
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Rechercher un réglage"]')
    expect(input).not.toBeNull()
    await act(async () => {
      input!.focus()
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'Vente sans stock')
      input!.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'Vente sans stock' }))
    })
    const hit = host.querySelector('[data-testid="settings-search-hit-sell-without-stock"]')
    expect(hit).not.toBeNull()
    expect(hit?.querySelector('strong')?.textContent?.toLowerCase()).toContain('vente')
    await act(async () => {
      hit!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    for (let i = 0; i < 20; i += 1) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20))
      })
      if (host.querySelector('#sell-without-stock')) break
    }
    expect(host.querySelector('[data-testid="path"]')?.textContent).toContain(
      '/app/settings/inventaire/regles-stock',
    )
    expect(host.querySelector('#sell-without-stock')).not.toBeNull()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('reduced-motion snapshot: settings nav uses opacity-only motion', () => {
    document.documentElement.dataset.motion = 'reduced'
    const router = settingsRouter(['/app/settings/compte'])
    act(() => {
      root.render(<RouterProvider router={router} />)
    })
    const nav = host.querySelector('[data-testid="settings-nav"]')
    expect(nav).not.toBeNull()
    expect({
      motion: document.documentElement.dataset.motion,
      enter: nav?.classList.contains('settings-nav-enter'),
      stagger: nav?.querySelector('.settings-nav-stagger') != null,
      reducedRule: '100ms opacity, no translate/blur/stagger',
    }).toMatchSnapshot()
  })
})
