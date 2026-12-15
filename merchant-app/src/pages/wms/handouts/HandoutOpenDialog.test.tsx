// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { VariantSearchHit } from '@/lib/inventory-api'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  sent: null as null | { lines: Array<Record<string, unknown>> },
  locationsOff: true,
  role: 'OWNER' as string,
  sources: {} as Record<string, Array<{ locationId: string; code: string; physical: number }>>,
}))

const HIT_V1 = vi.hoisted(
  (): VariantSearchHit =>
    ({
      id: 'v1',
      title: 'Wax A',
      sku: 'WA',
      available: 500,
      product: { id: 'p1', title: 'Wax', imageUrl: null },
      formats: [2, 3],
    }) as VariantSearchHit,
)

const HIT_V2 = vi.hoisted(
  (): VariantSearchHit =>
    ({
      id: 'v2',
      title: 'Wax B',
      sku: 'WB',
      available: 500,
      product: { id: 'p2', title: 'Wax B', imageUrl: null },
      formats: [] as number[],
    }) as VariantSearchHit,
)

const HIT_NOPACK = vi.hoisted(
  (): VariantSearchHit =>
    ({
      id: 'v3',
      title: 'Plain',
      sku: 'PL',
      available: 50,
      product: { id: 'p3', title: 'Plain', imageUrl: null },
      formats: [] as number[],
    }) as VariantSearchHit,
)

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
      return { data: { orders: [], formats: [] }, isLoading: false, isPending: false, isFetched: true, refetch: vi.fn() }
    }
    if (kind === 'overdue') return { data: { items: [] }, isLoading: false, isPending: false, isFetched: true, refetch: vi.fn() }
    return { data: undefined, isLoading: false, isPending: false, isFetched: false, refetch: vi.fn() }
  },
}))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({}) }))
vi.mock('@/auth/auth-context', () => ({
  useAuth: () => ({ token: 'tok', user: { id: 'u1', membershipRole: state.role } }),
}))
vi.mock('./use-return-locations', () => ({
  useLocationsOff: () => state.locationsOff,
}))
vi.mock('./VariantPicker', () => ({
  VariantPicker: ({ onPick }: { onPick: (h: VariantSearchHit) => void }) => (
    <div>
      <button type="button" data-testid="pick-v1" onClick={() => onPick(HIT_V1)}>
        v1
      </button>
      <button type="button" data-testid="pick-v2" onClick={() => onPick(HIT_V2)}>
        v2
      </button>
      <button type="button" data-testid="pick-nopack" onClick={() => onPick(HIT_NOPACK)}>
        v3
      </button>
    </div>
  ),
}))
vi.mock('@/lib/wms-handout-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/wms-handout-api')>()),
  fetchHandoutSources: vi.fn(async (_t: string, _w: string, variantId: string) => ({
    locations: state.sources[variantId] ?? [],
    holders: [],
  })),
  fetchPrepackWaiting: vi.fn(async () => ({ orders: [], formats: [] })),
  openHandout: vi.fn(async (_t: string, body: { lines: Array<Record<string, unknown>> }) => {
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
  const card = document.body.querySelector<HTMLButtonElement>('[data-testid="handout-worker-u1"]')
  if (!card) throw new Error('worker card missing')
  await act(async () => card.click())
}

async function switchToScan() {
  const tab = [...document.body.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').includes('wmsHandout.open.mode.scan'),
  )
  if (!tab) throw new Error('scan mode tab missing')
  await act(async () => tab.click())
}

const input = (label: string) => document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!

const submitBtn = () =>
  [...document.body.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').includes('wmsHandout.open.submitBags'),
  )!

describe('HandoutOpenDialog', () => {
  beforeEach(() => {
    state.sent = null
    state.locationsOff = true
    state.role = 'OWNER'
    state.sources = {
      v1: [{ locationId: 'loc1', code: 'A-01', physical: 500 }],
      v2: [{ locationId: 'loc1', code: 'A-01', physical: 500 }],
      v3: [{ locationId: 'loc1', code: 'A-01', physical: 50 }],
    }
    document.body.innerHTML = ''
    vi.mocked(openHandout).mockClear()
  })

  it('hands out two products with qty and packPlan from bag counts', async () => {
    mount()
    await pickWorker()
    await switchToScan()
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[data-testid="pick-v1"]')!.click()
    })
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[data-testid="pick-v2"]')!.click()
    })
    typeInto(input('wmsHandout.bag.pack|n=3'), '40')
    typeInto(input('wmsHandout.bag.pack|n=2'), '50')
    // No-pack product (v2) uses Sac ×1 — last matching stepper after v1’s optional unit row.
    const sacInputs = [
      ...document.body.querySelectorAll<HTMLInputElement>('input[aria-label="wmsHandout.open.sacSize|n=1"]'),
    ]
    expect(sacInputs.length).toBeGreaterThanOrEqual(1)
    typeInto(sacInputs[sacInputs.length - 1]!, '10')
    expect(submitBtn()!.disabled).toBe(false)
    await act(async () => submitBtn()!.click())
    expect(openHandout).toHaveBeenCalledTimes(1)
    expect(state.sent?.lines).toEqual([
      {
        variantId: 'v1',
        qty: 220,
        fromLocationId: 'loc1',
        packPlan: [
          { size: 2, bags: 50 },
          { size: 3, bags: 40 },
        ],
      },
      {
        variantId: 'v2',
        qty: 10,
        fromLocationId: 'loc1',
        packPlan: [{ size: 1, bags: 10 }],
      },
    ])
  })

  it('blocks confirm when units exceed physical stock', async () => {
    state.sources.v1 = [{ locationId: 'loc1', code: 'A-01', physical: 5 }]
    mount()
    await pickWorker()
    await switchToScan()
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[data-testid="pick-v1"]')!.click()
    })
    typeInto(input('wmsHandout.bag.pack|n=3'), '2')
    expect(submitBtn()!.disabled).toBe(true)
    expect(document.querySelector('[title*="wmsHandout.open.stockInsufficient"]')).toBeTruthy()
  })

  it('shows define packs in the row menu when the product has no pack formats', async () => {
    const proto = HTMLElement.prototype as HTMLElement & {
      hasPointerCapture?: (id: number) => boolean
      setPointerCapture?: (id: number) => void
      releasePointerCapture?: (id: number) => void
    }
    if (!proto.hasPointerCapture) proto.hasPointerCapture = () => false
    if (!proto.setPointerCapture) proto.setPointerCapture = () => undefined
    if (!proto.releasePointerCapture) proto.releasePointerCapture = () => undefined

    mount()
    await pickWorker()
    await switchToScan()
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[data-testid="pick-nopack"]')!.click()
    })
    const more = document.body.querySelector<HTMLButtonElement>('[aria-label="wmsHandout.open.more"]')
    expect(more).toBeTruthy()
    await act(async () => {
      more!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }))
      more!.click()
    })
    expect(document.body.textContent).toContain('wmsHandout.open.definePacks')
    const link = document.body.querySelector('a[href*="p3"]')
    expect(link).not.toBeNull()
  })

  it('shows orders mode as the default segmented control', async () => {
    mount()
    await pickWorker()
    expect(document.body.textContent).toContain('wmsHandout.open.mode.orders')
    expect(document.body.textContent).toContain('wmsHandout.open.mode.scan')
    expect(document.body.textContent).toContain('wmsHandout.open.emptyOrdersTitle')
  })
})
