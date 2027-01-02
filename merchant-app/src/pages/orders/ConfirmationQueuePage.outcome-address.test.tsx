// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { loadClientGeo } from '@/lib/load-client-geo'
import { PERMISSION_PRESETS } from '@afterlead/shared'

import { ConfirmationQueuePage } from './ConfirmationQueuePage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const authStub: AuthContextValue = {
  token: 'test-token',
  user: {
    id: 'u1',
    email: 'agent@afterlead.test',
    fullName: 'Agent',
    tenantId: 't1',
    tenantName: 'Demo',
    tenantSlug: 'wms-demo',
    membershipRole: 'AGENT',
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

const session = {
  state: 'ACTIVE',
  session: {
    id: 's1',
    startedAt: '2026-12-23T10:00:00.000Z',
    pausedAt: null,
    pausedMs: 0,
    processedCount: 0,
    confirmedCount: 0,
  },
  currentOrderId: 'ord-queue',
  callHoursOpen: true,
  callHoursNextOpenAt: null,
  agent: { id: 'u1', name: 'Agent' },
  prefs: {},
  stats: {
    processedToday: 0,
    confirmedToday: 0,
    processedInSession: 0,
    confirmedInSession: 0,
    hasConnectedStore: true,
    nextCallbackAt: null,
    waiting: 2,
  },
}

function card(
  id: string,
  phone: string,
  name: string,
  number: string,
  address: Partial<ConfirmationOrderCard> = {},
): ConfirmationOrderCard {
  return {
    id,
    externalNumber: number,
    status: 'PENDING',
    source: 'manual',
    connection: null,
    boutique: null,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-23T10:00:00.000Z',
    attemptCount: 0,
    recallCount: 0,
    maxAttempts: 5,
    callbackAt: null,
    attempts: [],
    slaBreach: false,
    customerName: name,
    phone,
    phoneE164: `+216${phone.replace(/\s/g, '')}`,
    shippingAddress: 'Rue test',
    shippingGov: null,
    shippingCity: '',
    shippingLocality: null,
    shippingLandmark: null,
    shippingZip: null,
    customerAddressRaw: 'appelez le soir',
    shippingNotes: null,
    currency: 'TND',
    isCod: true,
    lines: [{ title: 'Produit', variantTitle: null, quantity: 1, unitPrice: 40, imageUrl: null, lineTotal: 40 }],
    subtotal: 40,
    shippingFee: 7,
    total: 47,
    history: {
      ready: true,
      count: 0,
      delivered: 0,
      returned: 0,
      refused: 0,
      lastCallAt: null,
      returnRate: 0,
      highRisk: false,
      items: [],
    },
    ...address,
  } as ConfirmationOrderCard
}

const noZoneOrder = card('ord-queue', '20 111 111', 'Queue Client', '1001')
const completeOrder = card('ord-queue', '20 111 111', 'Queue Client', '1001', {
  shippingGov: 'Ariana',
  shippingCity: 'Ariana Médina',
  customerAddressRaw: 'Rue test, Ariana',
})
const nextOrder = card('ord-next', '20 333 333', 'Next Client', '3003', {
  shippingGov: 'Ariana',
  shippingCity: 'Ariana Médina',
})

type MockState = {
  order: ConfirmationOrderCard
  outcomeBodies: unknown[]
  patchBodies: unknown[]
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function pathOf(input: RequestInfo | URL) {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = new URL(raw, 'http://localhost')
  return { path: url.pathname.replace(/^\/api/, ''), search: url.search }
}

async function waitFor(assert: () => void, timeoutMs = 4000) {
  const start = Date.now()
  let last: unknown
  while (Date.now() - start < timeoutMs) {
    try {
      assert()
      return
    } catch (err) {
      last = err
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25))
      })
    }
  }
  throw last
}

function phoneText() {
  return document.querySelector('a[href^="tel:"]')?.textContent?.trim() ?? null
}

function clickOutcome(outcome: string) {
  const tile = document.querySelector(`[data-outcome="${outcome}"]`) as HTMLButtonElement
  expect(tile).toBeTruthy()
  tile.click()
}

describe('confirmation outcomes and the address card', () => {
  let host: HTMLDivElement
  let root: Root
  let mock: MockState

  beforeEach(async () => {
    await loadClientGeo()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    mock = { order: noZoneOrder, outcomeBodies: [], patchBodies: [] }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const { path } = pathOf(input)
        const method = (init?.method || 'GET').toUpperCase()
        const body = init?.body ? JSON.parse(String(init.body)) : null
        if (path === '/auth/me') return json(authStub.user)
        if (path === '/team/my-access') {
          return json({
            isAdmin: false,
            permissions: [...PERMISSION_PRESETS.confirmation_agent],
            viewAssignedOnly: true,
            stages: [],
          })
        }
        if (path === '/inventory/settings') {
          return json({
            wmsEnabled: true,
            reservationMode: 'PARCEL_ONLY',
            stockSourceMode: 'AFTER_LEAD',
            allowConfirmWithoutParcel: true,
          })
        }
        if (path === '/confirmation/session' || path.startsWith('/confirmation/session')) return json(session)
        if (path.startsWith('/confirmation/boot')) {
          return json({ session, next: { empty: false, order: mock.order, prefetch: null }, elapsedMs: 1 })
        }
        if (path === '/confirmation/next') return json({ empty: false, order: nextOrder, prefetch: null })
        if (path === '/confirmation/prefetch') return json({ order: null })
        if (path === '/confirmation/settings') return json({ callOutcomeRules: [], callOutcomeDefaults: [] })
        if (path === '/confirmation/pulse') {
          return json({
            ok: true,
            renewed: 1,
            current: { orderId: body?.orderId, kind: 'CURRENT', status: 'renewed' },
            stats: session.stats,
            navBadge: { dueNow: 0, scheduledLater: 0, blocked: 0, nextCallbackAt: null, nextCallbackRef: null },
          })
        }
        if (path === '/confirmation/stream') {
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(': connected\n\n'))
            },
          })
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
        }
        if (path === '/confirmation/outcome') {
          mock.outcomeBodies.push(body)
          return json({ ok: true, order: nextOrder })
        }
        if (path.startsWith('/confirmation/order/') && method === 'PATCH') {
          mock.patchBodies.push(body)
          return json({ empty: false, order: mock.order })
        }
        if (path.startsWith('/orders/phone-stats')) return json({ orders: 1, delivered: 0, returns: 0 })
        if (path.includes('carrier')) return json({ carrierId: null, carrierKey: null, requiresDelegation: true })
        if (path === '/inventory/stock/preview') {
          return json({
            reservationMode: 'PARCEL_ONLY',
            allowConfirmWithoutParcel: true,
            allowConfirmUnmapped: true,
            willAwaitStock: false,
            lines: [{ mappingStatus: 'MAPPED', tone: 'green', units: 1 }],
          })
        }
        if (path.startsWith('/confirmation/')) return json({ ok: true, ...session })
        if (method === 'GET') return json({ items: [], total: 0 })
        return json({ ok: true })
      }),
    )
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  async function openQueue() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const tree: ReactNode = (
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <AuthContext.Provider value={authStub}>
            <MemoryRouter>
              <ConfirmationQueuePage />
            </MemoryRouter>
          </AuthContext.Provider>
        </TooltipProvider>
      </QueryClientProvider>
    )
    act(() => root.render(tree))
    await waitFor(() => {
      expect(phoneText()).toBe('20 111 111')
      expect(document.querySelector('[data-outcome="no_answer"]')).toBeTruthy()
    })
  }

  async function expectNextCard(outcome: string) {
    await waitFor(() => {
      expect(mock.outcomeBodies.length).toBeGreaterThan(0)
    })
    expect(mock.outcomeBodies[0]).toMatchObject({ outcome, orderIds: ['ord-queue'] })
    await waitFor(() => {
      expect(phoneText()).toBe('20 333 333')
    })
  }

  it('sends Sans réponse when the order has no gouvernorat or délégation', async () => {
    await openQueue()
    await act(async () => {
      clickOutcome('no_answer')
    })
    await expectNextCard('no_answer')
    expect(mock.patchBodies).toEqual([])
  })

  it('sends Occupé when the order has no gouvernorat or délégation', async () => {
    await openQueue()
    await act(async () => {
      clickOutcome('busy')
    })
    await expectNextCard('busy')
    expect(mock.patchBodies).toEqual([])
  })

  it('sends Annulée with a reason when the order has no gouvernorat or délégation', async () => {
    await openQueue()
    await act(async () => {
      clickOutcome('cancelled')
    })
    await waitFor(() => {
      expect(document.body.textContent).toContain('Client a annulé')
    })
    await act(async () => {
      const chip = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Client a annulé')
      chip!.click()
    })
    await expectNextCard('cancelled')
    expect(mock.outcomeBodies[0]).toMatchObject({ reason: 'client_cancelled' })
    expect(mock.patchBodies).toEqual([])
  })

  it('sends Rappeler when the order has no gouvernorat or délégation', async () => {
    await openQueue()
    await act(async () => {
      clickOutcome('recall')
    })
    await waitFor(() => {
      expect(document.body.textContent).toContain('15 min')
    })
    await act(async () => {
      const chip = [...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent?.includes('15 min'))
      ;(chip as HTMLElement).click()
    })
    await expectNextCard('recall')
    expect(mock.patchBodies).toEqual([])
  })

  it('sends Annulée with the note when the délégation draft is invalid, and saves nothing', async () => {
    mock.order = completeOrder
    await openQueue()
    await waitFor(() => {
      expect(document.querySelector('[data-testid="address-edit"]')).toBeTruthy()
    })
    await act(async () => {
      ;(document.querySelector('[data-testid="address-edit"]') as HTMLButtonElement).click()
    })
    const input = document.querySelector('[data-testid="address-deleg-input"]') as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      input.focus()
      setValue?.call(input, 'xyz-pas-une-delegation')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      const tile = document.querySelector('[data-outcome="cancelled"]') as HTMLButtonElement
      tile.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      tile.click()
    })
    await waitFor(() => {
      expect(document.body.textContent).toContain('Client a annulé')
    })
    await act(async () => {
      const chip = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Client a annulé')
      chip!.click()
    })
    await expectNextCard('cancelled')
    expect(mock.patchBodies).toEqual([])
    expect(document.querySelector('[data-testid="confirmation-address-note"]')?.textContent).toContain(
      'Adresse non enregistrée',
    )
  })

  it('still blocks Confirmé when the order has no address', async () => {
    await openQueue()
    const confirm = document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    await waitFor(() => {
      expect(document.body.textContent).toMatch(/Gouvernorat manquant|Délégation manquante|Adresse non enregistrée/)
    })
    await act(async () => {
      confirm.click()
    })
    expect(mock.outcomeBodies).toEqual([])
    expect(phoneText()).toBe('20 111 111')
  })
})
