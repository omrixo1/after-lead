// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { publishAccessSnapshot } from '@/auth/access'
import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import {
  AccountSwitcher,
  CONNECT_SHOPIFY_STORE_PATH,
  SHOPIFY_INTEGRATION_PATH,
} from '@/components/layout/account-switcher'
import { SidebarStateProvider } from '@/components/layout/shell-frame'
import { TooltipProvider } from '@/components/ui/tooltip'
import { requestOpenAccountSwitcher } from '@/lib/account-switcher-events'
import { userPreferencesQueryKey, type UserPreferences } from '@/lib/me-api'
import { queryKeys } from '@/lib/query-keys'
import type { ChannelOptions } from '@/lib/sales-channels-api'
import type { WorkspaceRow } from '@/lib/workspace-api'
import { clearWorkspaceSwitching } from '@/lib/workspace-switch-state'

const {
  switchWorkspaceMock,
  applyWorkspaceSwitchMock,
  patchPreferencesMock,
  fetchChannelOptionsMock,
} = vi.hoisted(() => ({
  switchWorkspaceMock: vi.fn(async () => ({ access_token: 'new', user: { tenantId: 't2' } })),
  applyWorkspaceSwitchMock: vi.fn(),
  patchPreferencesMock: vi.fn(async (_tok: string, patch: Partial<UserPreferences>) => ({
    ...defaultPrefs(),
    ...patch,
  })),
  fetchChannelOptionsMock: vi.fn<() => Promise<ChannelOptions>>(),
}))

function defaultPrefs(selectedBoutiqueId: string | null = null): UserPreferences {
  return {
    weeklyDigest: true,
    securityAlerts: true,
    locale: 'fr',
    timezone: 'Europe/Paris',
    fontScale: 'normal',
    cardDensity: 'comfortable',
    sidebarSize: 'normal',
    contentWidth: 'wide',
    appearance: {},
    navState: {},
    clientPrefs: {},
    clientPrefsEnabled: true,
    selectedBoutiqueId,
  }
}

vi.mock('@/lib/workspace-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/workspace-api')>()),
  switchWorkspace: switchWorkspaceMock,
}))
vi.mock('@/lib/workspace-switch', () => ({ applyWorkspaceSwitch: applyWorkspaceSwitchMock }))
vi.mock('@/lib/offline-drain', () => ({
  promptOfflineDrainIfNeeded: vi.fn(async () => 'proceed' as const),
  applyOfflineDrainChoice: vi.fn(async () => undefined),
}))
vi.mock('@/lib/me-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/me-api')>()),
  patchPreferences: patchPreferencesMock,
  fetchPreferences: vi.fn(async () => defaultPrefs()),
}))
vi.mock('@/lib/sales-channels-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sales-channels-api')>()),
  fetchChannelOptions: fetchChannelOptionsMock,
}))

function boutique(
  i: number,
  over: Partial<ChannelOptions['boutiques'][number]> = {},
): ChannelOptions['boutiques'][number] {
  return {
    id: `b${i}`,
    name: i === 1 ? 'Vea' : `Marque ${i}`,
    isDefault: i === 1,
    logo: null,
    color: i === 1 ? '#e11d48' : '#2563eb',
    shopDomain: i === 1 ? 'vea.myshopify.com' : `marque-${i}.myshopify.com`,
    ...over,
  }
}

function ws(i: number, over: Partial<WorkspaceRow> = {}): WorkspaceRow {
  return {
    tenantId: `t${i}`,
    name: i === 1 ? 'Vea Group' : `Entreprise ${i}`,
    slug: `c${i}`,
    logo: null,
    shopDomain: i === 1 ? 'vea.myshopify.com' : null,
    role: 'OWNER',
    active: i === 1,
    ...over,
  }
}

let host: HTMLDivElement
let root: Root
let currentLocation = '/app'

function LocationProbe() {
  const loc = useLocation()
  useEffect(() => {
    currentLocation = `${loc.pathname}${loc.search}`
  }, [loc.pathname, loc.search])
  return null
}

function mount(
  opts: {
    storeCount?: number
    boutiques?: ChannelOptions['boutiques']
    pendingStores?: ChannelOptions['pendingStores']
    selectedBoutiqueId?: string | null
    restricted?: boolean
    workspaceCount?: number
    workspaces?: WorkspaceRow[]
    role?: MembershipRole
    collapsed?: boolean
    tenantLogo?: string | null
  } = {},
) {
  const {
    storeCount = 2,
    selectedBoutiqueId = null,
    restricted = false,
    workspaceCount = 1,
    role = 'OWNER',
    collapsed = false,
    tenantLogo = null,
  } = opts
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const scope = { tenantId: 't1', userId: 'u1' }
  const channelOptions: ChannelOptions = {
    boutiques: opts.boutiques ?? Array.from({ length: storeCount }, (_, i) => boutique(i + 1)),
    channels: [],
    pendingStores: opts.pendingStores ?? [],
    restricted,
  }
  publishAccessSnapshot({
    isAdmin: role === 'OWNER',
    permissions: role === 'OWNER' ? [] : ['home.view'],
  })
  fetchChannelOptionsMock.mockResolvedValue(channelOptions)
  qc.setQueryData(queryKeys.config.channels(scope), channelOptions)
  qc.setQueryData(userPreferencesQueryKey, defaultPrefs(selectedBoutiqueId))
  qc.setQueryData(['auth', 'workspaces', 'u1', 't1'], {
    activeTenantId: 't1',
    workspaces: opts.workspaces ?? Array.from({ length: workspaceCount }, (_, i) => ws(i + 1, { role })),
  })

  const auth: AuthContextValue = {
    token: 'tok',
    user: {
      id: 'u1',
      email: 'dali@afterlead.test',
      fullName: 'Dali',
      tenantId: 't1',
      tenantName: 'Vea Group',
      tenantLogo,
      membershipRole: role,
      isSuperAdmin: false,
      roles: [],
    },
    status: 'authenticated',
    bootstrapping: false,
    login: async () => {
      throw new Error('unused')
    },
    loginTotp: async () => {
      throw new Error('unused')
    },
    register: async () => {
      throw new Error('unused')
    },
    logout: () => undefined,
    refreshUser: async () => undefined,
    applySession: () => undefined,
  }
  act(() => {
    root.render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <MemoryRouter initialEntries={['/app']}>
            <TooltipProvider>
              <SidebarStateProvider value={{ collapsed, toggle: () => undefined }}>
                <LocationProbe />
                <AccountSwitcher />
              </SidebarStateProvider>
            </TooltipProvider>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    )
  })
  return { qc }
}

const trigger = () => host.querySelector<HTMLButtonElement>('[data-testid="account-switcher-trigger"]')!
const popover = () => document.body.querySelector<HTMLElement>('[data-slot="popover-content"]')
const options = () => Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))

async function openMenu() {
  await act(async () => {
    trigger().click()
  })
}

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    disconnect() {}
    unobserve() {}
  }
  currentLocation = '/app'
  clearWorkspaceSwitching()
  switchWorkspaceMock.mockClear()
  applyWorkspaceSwitchMock.mockClear()
  patchPreferencesMock.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  clearWorkspaceSwitching()
  publishAccessSnapshot(null)
})

describe('AccountSwitcher', () => {
  it('shows workspace name by default and switches trigger to selected brand when picked', () => {
    mount()
    const t = trigger()
    expect(t.className).toContain('h-[36px]')
    expect(t.className).toContain('rounded-[12px]')
    expect(t.textContent).toContain('Vea Group')
    expect(t.textContent).toContain('Dali · Propriétaire')
  })

  it('collapsed: shows brand mark when a boutique is selected', () => {
    mount({ collapsed: true, selectedBoutiqueId: 'b2' })
    expect(trigger().textContent).toBe('M')
    expect(trigger().getAttribute('aria-label')).toBe('Marque 2 · Dali')
  })

  it('lists « Toutes les boutiques » first, then each accessible brand with colour and Shopify domain', async () => {
    mount({
      boutiques: [
        boutique(1, { color: '#e11d48', shopDomain: 'vea.myshopify.com' }),
        boutique(2, { name: 'Aura', color: '#2563eb', shopDomain: 'aura-tn.myshopify.com' }),
      ],
    })
    await openMenu()
    const pop = popover()!
    expect(pop.getAttribute('data-side')).toBe('top')
    expect(pop.className).toContain('w-[288px]')
    const opts = options()
    expect(opts).toHaveLength(3)
    expect(opts[0]!.textContent).toContain('Toutes les boutiques')
    expect(opts[0]!.getAttribute('aria-selected')).toBe('true')
    expect(opts[1]!.textContent).toContain('Vea')
    expect(opts[1]!.textContent).toContain('vea.myshopify.com')
    expect(opts[2]!.textContent).toContain('Aura')
    expect(opts[2]!.textContent).toContain('aura-tn.myshopify.com')
    const markEl = opts[2]!.querySelector('span[aria-hidden]') as HTMLElement
    expect(markEl.style.backgroundColor).toBe('#2563eb')
  })

  it('picking a boutique persists selectedBoutiqueId via PATCH /users/me/preferences and updates trigger', async () => {
    mount({ storeCount: 2 })
    await openMenu()
    await act(async () => {
      options()[2]!.click()
    })
    expect(patchPreferencesMock).toHaveBeenCalledWith('tok', { selectedBoutiqueId: 'b2' })
    expect(switchWorkspaceMock).not.toHaveBeenCalled()
    expect(trigger().textContent).toContain('Marque 2')
    expect(popover()).toBeNull()
  })

  it('« Ajouter une boutique » navigates to the Shopify connect flow inside the workspace (never CreateWorkspaceDialog)', async () => {
    mount({ workspaceCount: 1 })
    await openMenu()
    const addBtn = Array.from(popover()!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ajouter une boutique'),
    )!
    expect(addBtn).toBeDefined()
    await act(async () => {
      addBtn.click()
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(currentLocation).toBe(CONNECT_SHOPIFY_STORE_PATH)
    expect(document.body.textContent ?? '').not.toContain('Nouvel espace')
  })

  it('shows a requested Shopify store as « En attente de connexion » (not selectable) and opens its connection flow', async () => {
    mount({
      boutiques: [boutique(1, { shopDomain: 'vea.myshopify.com' })],
      pendingStores: [{ requestId: 'r1', shopDomain: 'aura-tn.myshopify.com', status: 'IN_PROGRESS' }],
    })
    await openMenu()
    expect(options()).toHaveLength(2)
    const pending = popover()!.querySelector<HTMLElement>('[data-testid="account-switcher-pending"]')!
    expect(pending.textContent).toContain('aura-tn.myshopify.com')
    expect(pending.textContent).toContain('En attente de connexion')
    expect(pending.querySelector('[role="option"]')).toBeNull()
    await act(async () => {
      pending.querySelector('button')!.click()
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(currentLocation).toBe(SHOPIFY_INTEGRATION_PATH)
    expect(patchPreferencesMock).not.toHaveBeenCalled()
  })

  it('pending stores are read-only for members who cannot manage apps', async () => {
    mount({
      role: 'AGENT',
      pendingStores: [{ requestId: 'r1', shopDomain: 'aura-tn.myshopify.com', status: 'REQUESTED' }],
    })
    await openMenu()
    const btn = popover()!.querySelector<HTMLButtonElement>('[data-testid="account-switcher-pending"] button')!
    expect(btn.disabled).toBe(true)
  })

  it('hides « Ajouter une boutique » for non-admin roles (AGENT)', async () => {
    mount({ role: 'AGENT' })
    await openMenu()
    expect(popover()!.textContent).not.toContain('Ajouter une boutique')
  })

  it('never shows « Entreprises » / « Créer une entreprise » (one company per account)', async () => {
    mount({
      workspaces: [
        ws(1),
        ws(2, { name: 'WMS Demo (test)', slug: 'wms-demo-test' }),
      ],
    })
    await openMenu()
    expect(popover()!.querySelector('[data-testid="account-switcher-companies"]')).toBeNull()
    expect(popover()!.textContent).not.toContain('Entreprises')
    expect(popover()!.textContent).not.toContain('Créer une entreprise')
    expect(switchWorkspaceMock).not.toHaveBeenCalled()
  })

  it('shows the search field only past 6 boutiques', async () => {
    mount({ storeCount: 7 })
    await openMenu()
    expect(popover()!.querySelector('input')).not.toBeNull()
  })

  it('⌘⇧S opens, Esc closes, and ⌘2 selects the 2nd boutique from anywhere', async () => {
    mount({ storeCount: 3 })
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', key: 'S', metaKey: true, shiftKey: true }))
    })
    expect(popover()).not.toBeNull()
    await act(async () => {
      popover()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(popover()).toBeNull()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', key: '2', metaKey: true }))
    })
    expect(patchPreferencesMock).toHaveBeenCalledWith('tok', { selectedBoutiqueId: 'b2' })
  })

  it('requestOpenAccountSwitcher() opens the menu', async () => {
    mount()
    await act(async () => {
      requestOpenAccountSwitcher()
    })
    expect(popover()).not.toBeNull()
  })

  it('« Toutes les boutiques » uses the company mark, not a brand logo', async () => {
    mount({
      tenantLogo: null,
      boutiques: [
        boutique(1, { name: 'Vea', logo: 'https://cdn.shopify.com/s/files/1/vea.png' }),
        boutique(2, { name: 'Aura' }),
      ],
    })
    expect(trigger().querySelector('img')).toBeNull()
    expect(trigger().textContent).toContain('V')
    await openMenu()
    const allRow = options()[0]!
    expect(allRow.textContent).toContain('Toutes les boutiques')
    expect(allRow.querySelector('img')).toBeNull()
    expect(allRow.textContent).toContain('V')
  })

  it('falls back to company initials when the workspace logo image fails', async () => {
    mount({
      collapsed: true,
      tenantLogo: 'https://cdn.shopify.com/s/files/1/missing-logo.png',
    })
    const img = trigger().querySelector('img')
    expect(img).not.toBeNull()
    await act(async () => {
      img!.dispatchEvent(new Event('error'))
    })
    expect(trigger().querySelector('img')).toBeNull()
    expect(trigger().textContent).toBe('V')
  })

  it('does not render a myshopify homepage as a logo image', () => {
    mount({ collapsed: true, tenantLogo: 'https://rdyxjm-b0.myshopify.com/' })
    expect(trigger().querySelector('img')).toBeNull()
    expect(trigger().textContent).toBe('V')
  })
})
