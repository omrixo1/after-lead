// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import type { WarehouseRow } from '@/lib/inventory-api'
import { isSenderAddressComplete } from '@/lib/sender-address'
import { __storageFlushPending, __storageTestReset, setStorageIdentity, storageRemove } from '@/lib/storage'

import { SenderAddressBanner } from './SenderAddressBanner'
import { SenderAddressBlocker } from './SenderAddressBlocker'
import { SenderAddressDialog } from './SenderAddressDialog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const api = vi.hoisted(() => ({
  fetchWarehouses: vi.fn(),
  updateWarehouse: vi.fn(),
  fetchCompany: vi.fn(),
  patchCompany: vi.fn(),
}))

vi.mock('@/lib/inventory-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/inventory-api')>()),
  fetchWarehouses: api.fetchWarehouses,
  updateWarehouse: api.updateWarehouse,
}))

vi.mock('@/lib/company-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/company-api')>()),
  fetchCompany: api.fetchCompany,
  patchCompany: api.patchCompany,
}))

const incomplete: WarehouseRow = {
  id: 'wh1',
  name: 'Principal',
  code: null,
  governorate: null,
  city: null,
  address: null,
  phone: null,
  isDefault: true,
  active: true,
  priority: 0,
  archivedAt: null,
  externalLocationId: null,
}

const filled: WarehouseRow = {
  ...incomplete,
  governorate: 'Tunis',
  city: 'Bab Bhar',
  address: '12 rue de Marseille',
  phone: '92447177',
}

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

let host: HTMLDivElement
let root: Root
let warehouses: WarehouseRow[]

function render(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  act(() => {
    root.render(
      <AuthContext.Provider value={authStub}>
        <QueryClientProvider client={client}>{node}</QueryClientProvider>
      </AuthContext.Provider>,
    )
  })
  return client
}

async function waitFor(assert: () => void, timeout = 2500) {
  const start = Date.now()
  let last: unknown
  while (Date.now() - start < timeout) {
    try {
      assert()
      return
    } catch (err) {
      last = err
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20))
      })
    }
  }
  throw last
}

function TransmitHarness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <SenderAddressBlocker onComplete={() => setOpen(true)} />
      <SenderAddressDialog token="test-token" open={open} lockClose onOpenChange={setOpen} />
    </>
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  __storageTestReset()
  setStorageIdentity({ userId: 'u1', tenantId: 't1' })
  warehouses = [{ ...incomplete }]
  api.fetchWarehouses.mockReset()
  api.updateWarehouse.mockReset()
  api.fetchCompany.mockReset()
  api.patchCompany.mockReset()
  api.fetchWarehouses.mockImplementation(async () => warehouses)
  api.fetchCompany.mockResolvedValue({
    tradeName: 'Dolera',
    legalName: 'Dolera SARL',
    phone: '92447177',
    postalCode: '1000',
  })
  api.patchCompany.mockResolvedValue({})
  api.updateWarehouse.mockImplementation(async (_token: string, id: string, patch: Partial<WarehouseRow>) => {
    warehouses = warehouses.map((w) => (w.id === id ? { ...w, ...patch } : w))
    return warehouses.find((w) => w.id === id)!
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  storageRemove('senderAddressBannerDismissedAt')
  __storageFlushPending()
  __storageTestReset()
})

describe('sender address UI', () => {
  it('saves free sender fields, closes, and hides the banner', async () => {
    warehouses = [{ ...filled }]
    function Page() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <SenderAddressBanner />
          <SenderAddressDialog token="test-token" open={open} onOpenChange={setOpen} />
        </>
      )
    }
    render(<Page />)
    await waitFor(() => {
      expect(api.fetchWarehouses).toHaveBeenCalled()
      expect(document.querySelector('[data-testid="sender-address"]')).not.toBeNull()
    })
    expect((document.querySelector('[data-testid="sender-address"]') as HTMLInputElement).value).toBe(
      '12 rue de Marseille',
    )
    expect(document.querySelector('[data-testid="sender-preview"]')?.textContent).toContain('Dolera')

    const confirm = [...document.querySelectorAll<HTMLButtonElement>('[data-slot="dialog-footer"] button')].find(
      (b) => b.textContent === 'Enregistrer',
    )
    expect(confirm).toBeTruthy()
    await act(async () => {
      confirm!.click()
    })
    await waitFor(() => {
      expect(api.updateWarehouse).toHaveBeenCalled()
    })
    expect(api.updateWarehouse.mock.calls[0][2]).toMatchObject({
      governorate: 'Tunis',
      city: 'Bab Bhar',
      address: '12 rue de Marseille',
    })
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    })
    expect(isSenderAddressComplete(warehouses[0])).toBe(true)

    await waitFor(() => {
      expect(document.querySelector('[data-testid="sender-address-banner"]')).toBeNull()
    })

    act(() => root.unmount())
    root = createRoot(host)
    render(<SenderAddressBanner />)
    await waitFor(() => {
      expect(api.fetchWarehouses.mock.calls.length).toBeGreaterThan(1)
    })
    expect(document.querySelector('[data-testid="sender-address-banner"]')).toBeNull()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('lets × close the dialog when it is not required for the current action', async () => {
    warehouses = [{ ...incomplete }]
    render(<SenderAddressBanner />)
    await waitFor(() => {
      expect(document.querySelector('[data-testid="sender-address-banner"]')).not.toBeNull()
    })
    const complete = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Compléter')
    await act(async () => {
      complete!.click()
    })
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    })
    const close = document.querySelector<HTMLButtonElement>('[data-slot="modal-close"]')
    expect(close).not.toBeNull()
    await act(async () => {
      close!.click()
    })
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    })
    expect(document.querySelector('[data-testid="sender-address-banner"]')).not.toBeNull()
  })

  it('hides the banner for 24h after dismiss and shows it again after', async () => {
    warehouses = [{ ...incomplete }]
    render(<SenderAddressBanner />)
    await waitFor(() => {
      expect(document.querySelector('[data-testid="sender-address-banner"]')).not.toBeNull()
    })
    const dismiss = document.querySelector<HTMLButtonElement>('[aria-label="Masquer"]')
    expect(dismiss).not.toBeNull()
    await act(async () => {
      dismiss!.click()
      __storageFlushPending()
    })
    await waitFor(() => {
      expect(document.querySelector('[data-testid="sender-address-banner"]')).toBeNull()
    })

    act(() => root.unmount())
    root = createRoot(host)
    render(<SenderAddressBanner />)
    await waitFor(() => {
      expect(api.fetchWarehouses).toHaveBeenCalled()
    })
    expect(document.querySelector('[data-testid="sender-address-banner"]')).toBeNull()
  })

  it('opens the dialog from the transmit blocker', async () => {
    warehouses = [{ ...incomplete }]
    render(<TransmitHarness />)
    const blocker = document.querySelector<HTMLButtonElement>('[data-testid="sender-address-blocker"]')
    expect(blocker).not.toBeNull()
    await act(async () => {
      blocker!.click()
    })
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    })
    expect(document.body.textContent).toContain('Adresse d’expédition')
    expect(document.querySelector('[data-slot="modal-close"]')).toBeNull()
  })
})
