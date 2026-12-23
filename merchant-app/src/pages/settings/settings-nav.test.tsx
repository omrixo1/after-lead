// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import { SETTINGS_NAV_ENTER_MS, useSettingsChrome } from '@/components/layout/use-settings-chrome'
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

/** Same wiring as AppShell: the persistent layout decides when the nav plays its entrance. */
function PersistentShell() {
  const chrome = useSettingsChrome(useLocation().pathname)
  return (
    <>
      {chrome.showSettingsNav ? <SettingsNav leaving={chrome.leaving} enter={chrome.navEnter} /> : null}
      <Outlet />
    </>
  )
}

/** Elements the CSS rule `.settings-nav-enter .settings-nav-stagger` would animate (settings-nav-in). */
const enterAnimations = () => host.querySelectorAll('.settings-nav-enter .settings-nav-stagger').length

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
            <PersistentShell />
          </Providers>
        ),
        children: [
          { index: true, element: <div data-testid="home">home</div> },
          { path: 'orders', element: <div data-testid="orders">orders</div> },
          {
            path: 'settings',
            element: <SettingsLayout />,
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

  it('plays the entrance only when coming from outside settings', async () => {
    const router = settingsRouter(['/app/orders'])
    await renderRouter(router)
    const go = async (path: string) => {
      await act(async () => {
        await router.navigate(path)
      })
    }

    await go('/app/settings/compte')
    // Permissions are not cached on the first entry: bars first, then the stagger.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(enterAnimations()).toBeGreaterThan(0)
    const nav = host.querySelector('[data-testid="settings-nav"]')!

    let replays = 0
    const observer = new MutationObserver(() => {
      if (nav.classList.contains('settings-nav-enter')) replays += 1
    })
    observer.observe(nav, { attributes: true, attributeFilter: ['class'] })
    for (const path of ['/app/settings/entreprise', '/app/settings/equipe', '/app/settings/livraison']) {
      await go(path)
      expect(enterAnimations(), path).toBe(0)
    }
    observer.disconnect()
    expect(replays).toBe(0)
    expect(host.querySelector('[data-testid="settings-nav"]')).toBe(nav)

    await go('/app/orders')
    await go('/app/settings/compte')
    expect(enterAnimations()).toBeGreaterThan(0)
  })

  it('plays on first load of a settings URL, then drops the class once finished', async () => {
    const router = settingsRouter(['/app/settings/compte'])
    await renderRouter(router)
    expect(enterAnimations()).toBeGreaterThan(0)
    await act(async () => {
      await new Promise((r) => setTimeout(r, SETTINGS_NAV_ENTER_MS))
    })
    expect(enterAnimations()).toBe(0)
  })

  it('skeleton: real header, one 28px row per entry on the same grid, then the stagger', async () => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const respond = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/team/my-access')) await gate
      return respond(input, init)
    }))
    const router = settingsRouter(['/app/settings/compte'])
    await renderRouter(router)

    expect(host.querySelector('[aria-label="Retour depuis Réglages"]')).not.toBeNull()
    expect(host.querySelector('input[aria-label="Rechercher un réglage"]')).not.toBeNull()
    const bars = [...host.querySelectorAll('[data-testid="settings-nav-skeleton-row"]')]
    expect(host.querySelectorAll('[data-testid="settings-nav-item"]')).toHaveLength(0)
    expect(bars.every((row) => row.classList.contains('h-[28px]'))).toBe(true)
    expect(bars[0]!.parentElement!.className).toContain('gap-[2px]')
    expect(host.querySelector('[data-testid="settings-nav-list-skeleton"] .animate-pulse')).toBeNull()

    await act(async () => {
      release()
      await new Promise((r) => setTimeout(r, 50))
    })
    const items = [...host.querySelectorAll('[data-testid="settings-nav-item"]')]
    expect(host.querySelector('[data-testid="settings-nav-skeleton-row"]')).toBeNull()
    expect(items).toHaveLength(bars.length)
    expect(items.every((item) => item.classList.contains('h-[28px]'))).toBe(true)
    expect(enterAnimations()).toBe(items.length)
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

  it('reduced-motion snapshot: settings nav uses opacity-only motion', async () => {
    document.documentElement.dataset.motion = 'reduced'
    const router = settingsRouter(['/app/settings/compte'])
    await renderRouter(router)
    const nav = host.querySelector('[data-testid="settings-nav"]')
    expect(nav).not.toBeNull()
    expect({
      motion: document.documentElement.dataset.motion,
      enter: enterAnimations() > 0,
      stagger: nav?.querySelector('.settings-nav-stagger') != null,
      reducedRule: '100ms opacity, no translate/blur/stagger',
    }).toMatchSnapshot()
  })
})
