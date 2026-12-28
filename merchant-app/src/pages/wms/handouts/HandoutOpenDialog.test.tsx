// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PackTemplate } from '@/lib/wms-handout-api'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  sent: null as null | {
    lines: Array<Record<string, unknown>>
    packPlanMixed?: Array<{ templateId: string; parcels: number }>
  },
  locationsOff: true,
  sources: {} as Record<string, Array<{ locationId: string; code: string; physical: number; isDefault: boolean; reserved: number }>>,
}))

const TEMPLATES = vi.hoisted((): PackTemplate[] => {
  const line = (variantId: string, qty: number, title: string) => ({
    variantId,
    qty,
    variant: { id: variantId, sku: null, barcode: null, title, imageUrl: null, productTitle: title },
  })
  const base = (id: string, name: string, lines: ReturnType<typeof line>[], packQty: number | null): PackTemplate =>
    ({
      id,
      code: id,
      name,
      active: true,
      createdAt: '',
      units: lines.reduce((s, l) => s + l.qty, 0),
      packQty,
      lines,
      stock: { parcels: 0, reserved: 0, free: 0, byWarehouse: [] },
    }) as PackTemplate
  return [
    base('gel1', 'Gel · sac ×1', [line('gel', 1, 'Gel')], 1),
    base('g2', 'Gélules · sac ×2', [line('gelules', 2, 'Gélules')], 2),
    base('pack2', 'Pack 2', [line('gel', 1, 'Gel'), line('gelules', 2, 'Gélules')], null),
  ]
})

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
    locale: 'fr',
  }),
}))
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    const kind = queryKey.includes('workers')
      ? 'workers'
      : queryKey.includes('waiting')
        ? 'waiting'
        : queryKey.includes('overdue')
          ? 'overdue'
          : queryKey.includes('templates')
            ? 'templates'
            : queryKey.includes('detail')
              ? 'detail'
              : 'other'
    if (kind === 'workers') {
      return {
        data: [{ userId: 'u1', name: 'Ali', worker: true, phone: null }],
        isLoading: false,
        isPending: false,
        isFetched: true,
        refetch: vi.fn(),
      }
    }
    if (kind === 'waiting') {
      return { data: { orders: [{ id: 'o1' }], formats: [] }, isLoading: false, isPending: false, isFetched: true, refetch: vi.fn() }
    }
    if (kind === 'overdue') return { data: { items: [] }, isLoading: false, isPending: false, isFetched: true, refetch: vi.fn() }
    if (kind === 'templates') {
      return { data: TEMPLATES, isLoading: false, isPending: false, isFetched: true, refetch: vi.fn() }
    }
    return { data: undefined, isLoading: false, isPending: false, isFetched: false, refetch: vi.fn() }
  },
}))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({}) }))
vi.mock('@/auth/auth-context', () => ({
  useAuth: () => ({ token: 'tok', user: { id: 'u1', membershipRole: 'OWNER' } }),
}))
vi.mock('./use-return-locations', () => ({
  useLocationsOff: () => state.locationsOff,
}))
vi.mock('@/lib/wms-handout-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/wms-handout-api')>()),
  fetchHandoutSources: vi.fn(async (_t: string, _w: string, variantId: string) => ({
    locations: state.sources[variantId] ?? [],
    holders: [],
  })),
  fetchPrepackWaiting: vi.fn(async () => ({ orders: [], formats: [] })),
  fetchPackTemplates: vi.fn(async () => TEMPLATES),
  openHandout: vi.fn(async (_t: string, body: { lines: Array<Record<string, unknown>>; packPlanMixed?: Array<{ templateId: string; parcels: number }> }) => {
    state.sent = body
    return {
      id: 'h1',
      worker: { userId: 'u1', name: 'Ali' },
      status: 'OPEN',
      totals: { taken: 0 },
    }
  }),
  fetchHandoutWorkers: vi.fn(),
  fetchOverdueHandouts: vi.fn(async () => ({ items: [] })),
  addHandoutLines: vi.fn(),
  fetchHandout: vi.fn(),
}))
vi.mock('@/lib/team-api', () => ({ createEmployee: vi.fn() }))
vi.mock('./HandoutFinishDialog', () => ({
  HandoutFinishDialog: () => null,
}))
vi.mock('@afterlead/ui', async (orig) => ({
  ...(await orig<typeof import('@afterlead/ui')>()),
  toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

import { TooltipProvider } from '@/components/ui/tooltip'
import { openHandout } from '@/lib/wms-handout-api'

import { HandoutOpenDialog } from './HandoutOpenDialog'

function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() =>
    createRoot(host).render(
      <MemoryRouter>
        <TooltipProvider delayDuration={0}>
          <HandoutOpenDialog
            open
            onClose={() => undefined}
            warehouses={[{ id: 'w1', name: 'Main' }]}
            defaultWarehouseId="w1"
            openHandouts={[]}
            onDone={() => undefined}
          />
        </TooltipProvider>
      </MemoryRouter>,
    ),
  )
  return host
}

function typeInto(el: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function pickWorker() {
  const select = document.body.querySelector<HTMLButtonElement>('[data-testid="handout-worker-select"]')
  if (!select) throw new Error('worker select missing')
  await act(async () => select.click())
  const card = document.body.querySelector<HTMLButtonElement>('[data-testid="handout-worker-u1"]')
  if (!card) throw new Error('worker option missing')
  await act(async () => card.click())
}

async function flushSources() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const input = (label: string) => document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!

const submitBtn = () =>
  [...document.body.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').includes('wmsHandout.open.submitPrint'),
  )!

describe('HandoutOpenDialog', () => {
  beforeEach(() => {
    state.sent = null
    state.locationsOff = true
    state.sources = {
      gel: [{ locationId: 'loc1', code: 'A-01', physical: 74, isDefault: true, reserved: 0 }],
      gelules: [{ locationId: 'loc1', code: 'A-01', physical: 74, isDefault: true, reserved: 0 }],
    }
    document.body.innerHTML = ''
    vi.mocked(openHandout).mockClear()
  })

  it('hands out 3 Gel + 14 Gélules for 3 × Pack 2 and 4 × Gélules ×2', async () => {
    mount()
    await pickWorker()
    await flushSources()
    typeInto(input('Pack 2'), '3')
    typeInto(input('Gélules · sac ×2'), '4')
    await flushSources()
    expect(document.body.textContent).toContain('3')
    expect(document.body.textContent).toContain('8 + 6 = 14')
    expect(submitBtn()!.disabled).toBe(false)
    await act(async () => submitBtn()!.click())
    expect(openHandout).toHaveBeenCalledTimes(1)
    expect(state.sent?.packPlanMixed).toEqual([{ templateId: 'pack2', parcels: 3 }])
    expect(state.sent?.lines).toEqual([
      { variantId: 'gel', qty: 3, fromLocationId: 'loc1', packPlan: [] },
      { variantId: 'gelules', qty: 14, fromLocationId: 'loc1', packPlan: [{ size: 2, bags: 4 }] },
    ])
  })

  it('blocks confirm with the missing count when stock is short', async () => {
    state.sources.gel = [{ locationId: 'loc1', code: 'A-01', physical: 2, isDefault: true, reserved: 0 }]
    state.sources.gelules = [{ locationId: 'loc1', code: 'A-01', physical: 10, isDefault: true, reserved: 0 }]
    mount()
    await pickWorker()
    await flushSources()
    typeInto(input('Pack 2'), '3')
    typeInto(input('Gélules · sac ×2'), '4')
    await flushSources()
    expect(submitBtn()!.disabled).toBe(true)
    expect(document.body.textContent).toContain('wmsHandout.open.missing|n=1')
    expect(document.body.textContent).toContain('wmsHandout.open.missing|n=4')
  })

  it('lists parcel models instead of the old product steppers', async () => {
    mount()
    await pickWorker()
    expect(document.body.textContent).toContain('wmsHandout.assemble.title')
    expect(document.body.textContent).toContain('Pack 2')
    expect(document.body.textContent).not.toContain('wmsHandout.open.deselectAll')
    expect(document.body.textContent).not.toContain('wmsHandout.open.kitUnits')
  })
})
