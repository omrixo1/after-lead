// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { AccountSwitcher } from '@/components/layout/account-switcher'
import { SidebarStateProvider } from '@/components/layout/shell-frame'
import { TooltipProvider } from '@/components/ui/tooltip'
import { requestOpenAccountSwitcher } from '@/lib/account-switcher-events'
import type { WorkspaceRow } from '@/lib/workspace-api'
import { readWorkspaceSwitching, clearWorkspaceSwitching } from '@/lib/workspace-switch-state'

const { switchWorkspaceMock, applyWorkspaceSwitchMock } = vi.hoisted(() => ({
  switchWorkspaceMock: vi.fn(async () => ({ access_token: 'new', user: { tenantId: 't2' } })),
  applyWorkspaceSwitchMock: vi.fn(),
}))

vi.mock('@/lib/workspace-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/workspace-api')>()),
  switchWorkspace: switchWorkspaceMock,
}))
vi.mock('@/lib/workspace-switch', () => ({ applyWorkspaceSwitch: applyWorkspaceSwitchMock }))

function ws(i: number, over: Partial<WorkspaceRow> = {}): WorkspaceRow {
  return {
    tenantId: `t${i}`,
    name: i === 1 ? 'Vea' : `Boutique ${i}`,
    slug: `b${i}`,
    logo: null,
    shopDomain: i === 1 ? 'vea.myshopify.com' : null,
    role: 'OWNER',
    active: i === 1,
    ...over,
  }
}

let host: HTMLDivElement
let root: Root

function mount(opts: { count?: number; role?: MembershipRole; collapsed?: boolean; rows?: WorkspaceRow[] } = {}) {
  const { count = 2, role = 'OWNER', collapsed = false } = opts
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(['auth', 'workspaces', 'u1', 't1'], {
    activeTenantId: 't1',
    workspaces: opts.rows ?? Array.from({ length: count }, (_, i) => ws(i + 1, { role })),
  })
  const auth: AuthContextValue = {
    token: 'tok',
    user: {
      id: 'u1',
      email: 'dali@afterlead.test',
      fullName: 'Dali',
      tenantId: 't1',
      tenantName: 'Vea',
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
          <MemoryRouter>
            <TooltipProvider>
              <SidebarStateProvider value={{ collapsed, toggle: () => undefined }}>
                <AccountSwitcher />
              </SidebarStateProvider>
            </TooltipProvider>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    )
  })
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
  clearWorkspaceSwitching()
  switchWorkspaceMock.mockClear()
  applyWorkspaceSwitchMock.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  clearWorkspaceSwitching()
})

describe('AccountSwitcher', () => {
  it('shows the store and « user · role » in the 44px block', () => {
    mount()
    const t = trigger()
    expect(t.className).toContain('h-[44px]')
    expect(t.className).toContain('rounded-[13px]')
    expect(t.className).toContain('bg-white/[0.11]')
    expect(t.textContent).toContain('Vea')
    expect(t.textContent).toContain('Dali · Propriétaire')
  })

  it('collapsed: only the store mark, no text', () => {
    mount({ collapsed: true })
    expect(trigger().textContent).toBe('V')
    expect(trigger().getAttribute('aria-label')).toBe('Vea · Dali')
  })

  it('opens upward at 288px with the stores and the account rows', async () => {
    mount()
    await openMenu()
    const pop = popover()!
    expect(pop.getAttribute('data-side')).toBe('top')
    expect(pop.className).toContain('w-[288px]')
    expect(pop.hasAttribute('data-al-account-menu')).toBe(true)
    expect(options().map((o) => o.textContent)).toEqual([
      expect.stringContaining('Vea'),
      expect.stringContaining('Boutique 2'),
    ])
    expect(options()[0]!.getAttribute('aria-selected')).toBe('true')
    const text = pop.textContent ?? ''
    for (const label of [
      'Ajouter une boutique',
      'Mon compte',
      'Signaler un bug',
      'Se déconnecter',
      'dali@afterlead.test',
    ]) {
      expect(text).toContain(label)
    }
    expect(pop.querySelector('input')).toBeNull()
    // Theme, language, appearance and shortcuts live elsewhere (top bar, Réglages, « ? »).
    for (const gone of ['Apparence', 'Thème', 'Langue', 'Raccourcis clavier']) {
      expect(text).not.toContain(gone)
    }
    expect(pop.querySelector('[role="tab"]')).toBeNull()
  })

  it('collapsed: the popover opens to the side', async () => {
    mount({ collapsed: true })
    await openMenu()
    expect(popover()!.getAttribute('data-side')).toBe('right')
  })

  it('hides « Ajouter une boutique » for roles that cannot manage the workspace', async () => {
    mount({ role: 'AGENT' })
    await openMenu()
    expect(popover()!.textContent).not.toContain('Ajouter une boutique')
  })

  it('shows the search field only past 6 stores', async () => {
    mount({ count: 7 })
    await openMenu()
    expect(popover()!.querySelector('input')).not.toBeNull()
  })

  it('⌘⇧S opens, Esc closes', async () => {
    mount()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', key: 'S', metaKey: true, shiftKey: true }))
    })
    expect(popover()).not.toBeNull()
    await act(async () => {
      popover()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(popover()).toBeNull()
  })

  it('requestOpenAccountSwitcher() opens the same menu', async () => {
    mount()
    await act(async () => {
      requestOpenAccountSwitcher()
    })
    expect(popover()).not.toBeNull()
  })

  it('arrow keys move between rows and Enter switches through the existing flow', async () => {
    mount()
    await openMenu()
    expect(document.activeElement).toBe(options()[0])
    await act(async () => {
      options()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(document.activeElement).toBe(options()[1])
    await act(async () => {
      // Enter on a focused <button> is a click.
      options()[1]!.click()
    })
    expect(readWorkspaceSwitching()).toMatchObject({ tenantId: 't2', name: 'Boutique 2' })
    expect(switchWorkspaceMock).toHaveBeenCalledWith('tok', 't2')
    expect(applyWorkspaceSwitchMock).toHaveBeenCalledTimes(1)
    expect(popover()).toBeNull()
  })

  it('does not re-switch to the current store', async () => {
    mount()
    await openMenu()
    await act(async () => {
      options()[0]!.click()
    })
    expect(switchWorkspaceMock).not.toHaveBeenCalled()
  })

  it('current store first (48px, domain, ✓), others 36px with their ⌘n chip and a « test » tag on test workspaces', async () => {
    mount({ count: 3 })
    await openMenu()
    const [current, second, third] = options()
    expect(current!.className).toContain('h-[48px]')
    expect(current!.textContent).toContain('vea.myshopify.com')
    expect(current!.querySelector('svg')).not.toBeNull()
    expect(current!.querySelector('kbd')).toBeNull()
    expect(second!.className).toContain('h-[36px]')
    expect(second!.querySelector('kbd')!.textContent).toMatch(/^(⌘|Ctrl\+)2$/)
    expect(third!.querySelector('kbd')!.textContent).toMatch(/^(⌘|Ctrl\+)3$/)
    expect(second!.textContent).not.toContain('test')
  })

  it('tags test workspaces', async () => {
    mount({
      rows: [
        ws(1),
        ws(2, { name: 'WMS Demo', slug: 'wms-demo-test' }),
        ws(3, { name: 'Brand Aura', slug: 'brand-aura' }),
      ],
    })
    await openMenu()
    const [, demo, aura] = options()
    expect(demo!.textContent).toContain('test')
    expect(aura!.textContent).not.toContain('test')
  })

  it('⌘2 goes to the second store from anywhere (no menu open), ⌘1 on the current one does nothing', async () => {
    mount({ count: 3 })
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', key: '1', metaKey: true }))
    })
    expect(switchWorkspaceMock).not.toHaveBeenCalled()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3', key: '3', ctrlKey: true, cancelable: true }))
    })
    expect(readWorkspaceSwitching()).toMatchObject({ tenantId: 't3' })
    expect(switchWorkspaceMock).toHaveBeenCalledWith('tok', 't3')
  })

  it('⌘9 with fewer stores is left to the browser', async () => {
    mount({ count: 2 })
    const ev = new KeyboardEvent('keydown', { code: 'Digit9', key: '9', metaKey: true, cancelable: true })
    await act(async () => {
      window.dispatchEvent(ev)
    })
    expect(ev.defaultPrevented).toBe(false)
    expect(switchWorkspaceMock).not.toHaveBeenCalled()
  })

  it('the highlight follows the pointer and the arrows over every row, Home/End jump to the ends', async () => {
    mount()
    await openMenu()
    const items = Array.from(popover()!.querySelectorAll<HTMLElement>('[data-menu-item]'))
    expect(items.map((i) => i.textContent?.replace(/\s+/g, ' ').trim().slice(0, 10))).toHaveLength(6)
    await act(async () => {
      items[3]!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      items[3]!.dispatchEvent(new MouseEvent('mouseenter'))
    })
    expect(document.activeElement).toBe(items[3])
    await act(async () => {
      items[3]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(document.activeElement).toBe(items[5])
    await act(async () => {
      items[5]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(document.activeElement).toBe(items[0])
  })

  it('Esc closes and gives the focus back to the trigger', async () => {
    mount()
    trigger().focus()
    await openMenu()
    await act(async () => {
      popover()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(popover()).toBeNull()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(document.activeElement).toBe(trigger())
  })
})
