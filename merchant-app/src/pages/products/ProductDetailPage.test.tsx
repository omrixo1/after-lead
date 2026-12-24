// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import { ProductDetailSheet } from '@/pages/products/ProductDetailPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const api = vi.hoisted(() => ({
  fetchProductDetail: vi.fn(),
  fetchInventorySettings: vi.fn(),
  fetchCategories: vi.fn(),
  fetchOfferCandidateCount: vi.fn(),
  fetchMovements: vi.fn(),
  fetchWmsVariantBarcodes: vi.fn(),
  patchProduct: vi.fn(),
  patchVariant: vi.fn(),
  setReorderPoint: vi.fn(),
  upsertWmsBarcode: vi.fn(),
}))

vi.mock('@/lib/inventory-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/inventory-api')>()),
  ...api,
}))
vi.mock('@/lib/packs-api', () => ({
  fetchPack: vi.fn(),
}))
vi.mock('@/lib/sales-channels-api', () => ({
  fetchBoutiques: vi.fn(async () => ({ items: [] })),
  integrationLabel: () => 'Shopify',
}))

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

function kitVariant(
  id: string,
  title: string,
  gQty: number,
  gelQty: number,
  kitsPossible: number,
) {
  return {
    id,
    title,
    sku: id,
    barcode: null,
    price: 40,
    costPrice: null,
    isBundle: true,
    isQuantityOffer: false,
    available: kitsPossible,
    onHand: kitsPossible,
    reserved: id === 'p1' ? 2 : 0,
    kitLimiting: { variantId: 'g', title: 'Gélules', available: 5, qty: gQty },
    bundleComponents: [
      {
        qty: gQty,
        componentVariantId: 'g',
        componentVariant: { id: 'g', title: 'Default Title', sku: null, product: { title: 'Gélules' } },
      },
      {
        qty: gelQty,
        componentVariantId: 'l',
        componentVariant: { id: 'l', title: 'Default Title', sku: null, product: { title: 'Gel' } },
      },
    ],
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  api.fetchInventorySettings.mockResolvedValue({
    stockSourceMode: 'AFTER_LEAD',
    bundleComponentHasFreeColumn: false,
  })
  api.fetchCategories.mockResolvedValue([])
  api.fetchOfferCandidateCount.mockResolvedValue({ productIds: [] })
  api.fetchProductDetail.mockResolvedValue({
    id: 'prod',
    title: 'Dolera Pack Duo',
    status: 'ACTIVE',
    description: '<p>Duo <strong>bio</strong></p>',
    variants: [
      kitVariant('p1', 'Pack 1', 1, 1, 5),
      kitVariant('p2', 'Pack 2', 2, 1, 2),
      kitVariant('p3', 'Pack 3', 3, 2, 1),
    ],
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.body.innerHTML = ''
})

async function renderSheet(tab: 'stock' | 'details') {
  await act(async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    root.render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AuthContext.Provider value={authStub}>
            <ProductDetailSheet productId="prod" open onOpenChange={() => undefined} initialTab={tab} />
          </AuthContext.Provider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  })
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('kit product detail', () => {
  it('lists every variant composition with product names', async () => {
    await renderSheet('details')
    const text = document.body.textContent ?? ''
    expect(text).toContain('Pack 1 — 1× Gélules + 1× Gel')
    expect(text).toContain('Pack 2 — 2× Gélules + 1× Gel')
    expect(text).toContain('Pack 3 — 3× Gélules + 2× Gel')
    expect(text).not.toContain('Default Title')
    expect(document.querySelector('[data-testid="kit-edit-p3"]')).toBeTruthy()
    expect(text).not.toContain('Gratuit')
  })

  it('never shows Physique on a kit product', async () => {
    await renderSheet('stock')
    const text = document.body.textContent ?? ''
    expect(text).toContain('Kits possibles')
    expect(text).toContain('Réservé')
    expect(text).toContain('Composants')
    expect(text).not.toContain('Physique')
    expect(text).toContain('Jusqu’à 5 kits')
  })
})
