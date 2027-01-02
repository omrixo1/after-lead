// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/auth/auth-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { ConfirmationOrderCard } from '@/lib/confirmation-api'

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

function card(id: string, phone: string, name: string, number: string): ConfirmationOrderCard {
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
    shippingGov: 'Ariana',
    shippingCity: 'Ariana Médina',
    shippingLocality: null,
    shippingLandmark: null,
    shippingZip: null,
    customerAddressRaw: 'Rue test, Ariana',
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
  } as ConfirmationOrderCard
}

const queueOrder = card('ord-queue', '20 111 111', 'Queue Client', '1001')
const searchA = card('ord-a', '20 111 000', 'Slow A', '2001')
const searchB = card('ord-search', '20 222 222', 'Search Client', '2002')
const nextOrder = card('ord-next', '20 333 333', 'Next Client', '3003')

type MockState = {
  pulseLostFor: string | null
  nextDelayMs: number
  openDelayMs: Record<string, number>
  outcomeBodies: unknown[]
  sseNotify: (() => void) | null
  nextCalls: number
  openCalls: Record<string, number>
  holdAfterFirstOpen: boolean
  heldBy: string | null
  outcome409: boolean
  outcomeChanged409: boolean
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function pathOf(input: RequestInfo | URL) {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = new URL(raw, 'http://localhost')
  return { path: url.pathname.replace(/^\/api/, ''), search: url.search, url }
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

describe('confirmation search refresh', () => {
  let host: HTMLDivElement
  let root: Root
  let mock: MockState

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    mock = {
      pulseLostFor: 'ord-search',
      nextDelayMs: 0,
      openDelayMs: {},
      outcomeBodies: [],
      sseNotify: null,
      nextCalls: 0,
      openCalls: {},
      holdAfterFirstOpen: false,
      heldBy: null,
      outcome409: false,
      outcomeChanged409: false,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const { path, search } = pathOf(input)
        const method = (init?.method || 'GET').toUpperCase()
        const body = init?.body ? JSON.parse(String(init.body)) : null
        if (path === '/auth/me') return json(authStub.user)
        if (path === '/team/my-access') {
          return json({ isAdmin: true, permissions: [], viewAssignedOnly: false, stages: [] })
        }
        if (path === '/inventory/settings') {
          return json({ wmsEnabled: false, reservationMode: 'STOCK', stockSourceMode: 'AFTER_LEAD' })
        }
        if (path === '/confirmation/session' || path.startsWith('/confirmation/session')) return json(session)
        if (path.startsWith('/confirmation/boot')) {
          return json({ session, next: { empty: false, order: queueOrder, prefetch: null }, elapsedMs: 1 })
        }
        if (path === '/confirmation/next') {
          mock.nextCalls += 1
          if (mock.nextDelayMs) await new Promise((r) => setTimeout(r, mock.nextDelayMs))
          return json({ empty: false, order: nextOrder, prefetch: null })
        }
        if (path === '/confirmation/prefetch') return json({ order: null })
        if (path === '/confirmation/settings') return json({ callOutcomeRules: [], callOutcomeDefaults: [] })
        if (path.startsWith('/confirmation/search/card')) {
          const id = new URLSearchParams(search).get('orderId')
          return json({ order: id === searchA.id ? searchA : searchB, elapsedMs: 1 })
        }
        if (path.startsWith('/confirmation/search') && method === 'GET') {
          const q = new URLSearchParams(search).get('q') || ''
          const hit = q.includes('111000') ? searchA : searchB
          return json({
            items: [
              {
                id: hit.id,
                externalNumber: hit.externalNumber,
                customerName: hit.customerName,
                customerPhone: hit.phone,
                status: 'PENDING',
                createdAt: hit.createdAt,
                total: hit.total,
                currency: 'TND',
                history: { orders: 1, delivered: 0, refused: 0 },
              },
            ],
          })
        }
        if (path === '/confirmation/search/open') {
          mock.openCalls[body.orderId] = (mock.openCalls[body.orderId] ?? 0) + 1
          const delay = mock.openDelayMs[body.orderId] ?? 0
          if (delay) await new Promise((r) => setTimeout(r, delay))
          const order = body.orderId === searchA.id ? searchA : searchB
          if (mock.holdAfterFirstOpen && (mock.openCalls[body.orderId] ?? 0) > 1) {
            return json({ order, readOnly: true, heldBy: mock.heldBy, parked: true, elapsedMs: 1 })
          }
          return json({ order, readOnly: false, heldBy: null, parked: true, elapsedMs: 1 })
        }
        if (path === '/confirmation/pulse') {
          const lost = mock.pulseLostFor && body?.orderId === mock.pulseLostFor
          return json({
            ok: true,
            renewed: lost ? 0 : 1,
            dropped: lost || undefined,
            current: {
              orderId: body?.orderId,
              kind: 'CURRENT',
              status: lost ? 'lost' : 'renewed',
            },
            stats: session.stats,
            navBadge: { dueNow: 0, scheduledLater: 0, blocked: 0, nextCallbackAt: null, nextCallbackRef: null },
          })
        }
        if (path === '/confirmation/stream') {
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(': connected\n\n'))
              mock.sseNotify = () => {
                controller.enqueue(new TextEncoder().encode('data: {"reason":"new_order"}\n\n'))
              }
            },
          })
          return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
        }
        if (path === '/confirmation/outcome') {
          mock.outcomeBodies.push(body)
          if (mock.outcome409) {
            return json(
              {
                message: 'Commande reprise par Sami',
                messageCode: 'confirmation.orderTakenBy',
                messageParams: { name: 'Sami' },
              },
              409,
            )
          }
          if (mock.outcomeChanged409) {
            return json(
              {
                message: 'Commande modifiée — rechargée',
                messageCode: 'confirmation.orderChangedByOther',
              },
              409,
            )
          }
          return json({ ok: true, order: nextOrder })
        }
        if (path.startsWith('/orders/phone-stats')) return json({ orders: 1, delivered: 0, returns: 0 })
        if (path.includes('carrier')) return json({ carrierId: null, carrierKey: null, requiresDelegation: true })
        if (path === '/inventory/stock/preview') return json({ reservationMode: 'STOCK', lines: [] })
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

  function renderPage() {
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
  }

  async function openQueue() {
    renderPage()
    await waitFor(() => {
      expect(phoneText()).toBe('20 111 111')
    })
  }

  async function searchAndPick(digits: string, phone: string) {
    const input = document.querySelector('[data-testid="confirmation-search"]') as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      input.focus()
      setValue?.call(input, digits)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await waitFor(() => {
      expect(document.querySelector('[data-testid="confirmation-search-results"] [role="option"]')).toBeTruthy()
    })
    await act(async () => {
      ;(document.querySelector('[data-testid="confirmation-search-results"] [role="option"]') as HTMLButtonElement).click()
    })
    await waitFor(() => {
      expect(phoneText()).toBe(phone)
    })
  }

  it('keeps the searched order open after a background pulse refresh', async () => {
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800))
    })
    expect(phoneText()).toBe('20 222 222')
    expect(document.querySelector('[data-testid="confirmation-inbound-bar"]')).toBeTruthy()
  })

  it('keeps the fast search result when a slower earlier response arrives later', async () => {
    mock.pulseLostFor = null
    mock.openDelayMs = { 'ord-a': 400 }
    await openQueue()
    await searchAndPick('20111000', '20 111 000')
    await searchAndPick('20222222', '20 222 222')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600))
    })
    expect(phoneText()).toBe('20 222 222')
  })

  it('does not change the open searched order when a realtime queue signal arrives', async () => {
    mock.pulseLostFor = null
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    await act(async () => {
      mock.sseNotify?.()
      await new Promise((r) => setTimeout(r, 300))
    })
    expect(phoneText()).toBe('20 222 222')
  })

  it('sends the displayed orderId when confirming after a background refresh', async () => {
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800))
    })
    expect(phoneText()).toBe('20 222 222')
    const confirm = document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement
    expect(confirm).toBeTruthy()
    await act(async () => {
      confirm.click()
    })
    await waitFor(() => {
      expect(mock.outcomeBodies.length).toBeGreaterThan(0)
    })
    expect(mock.outcomeBodies[0]).toMatchObject({ orderIds: ['ord-search'] })
  })

  it('keeps a pinned order and disables actions when another agent holds the lock', async () => {
    mock.holdAfterFirstOpen = true
    mock.heldBy = 'Sami'
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    await waitFor(() => {
      expect(document.querySelector('[data-testid="confirmation-pin-lock-banner"]')?.textContent).toContain(
        'Commande en cours de traitement par Sami',
      )
    })
    expect(phoneText()).toBe('20 222 222')
    expect(mock.nextCalls).toBe(0)
    expect(mock.openCalls['ord-search']).toBeGreaterThan(1)
    expect((document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement).disabled).toBe(true)
    expect((document.querySelector('[data-testid="confirmation-edit"]') as HTMLButtonElement).disabled).toBe(true)
    expect(document.querySelector('[data-testid="confirmation-call"]')?.getAttribute('aria-disabled')).toBe('true')
    expect(document.querySelector('[data-testid="confirmation-pin-lock-retry"]')).toBeNull()
  })

  it('re-acquires a free lock on the same pinned order and keeps actions enabled', async () => {
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    await waitFor(() => {
      expect(mock.openCalls['ord-search']).toBeGreaterThan(1)
    })
    expect(phoneText()).toBe('20 222 222')
    expect(mock.nextCalls).toBe(0)
    expect(document.querySelector('[data-testid="confirmation-pin-lock-banner"]')).toBeNull()
    expect((document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement).disabled).toBe(false)
    expect((document.querySelector('[data-testid="confirmation-edit"]') as HTMLButtonElement).disabled).toBe(false)
    expect(document.querySelector('[data-testid="confirmation-call"]')?.getAttribute('aria-disabled')).toBeNull()
  })

  it('shows the pin-lock banner when confirm returns 409', async () => {
    mock.pulseLostFor = null
    mock.outcome409 = true
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    const confirm = document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    await act(async () => {
      confirm.click()
    })
    await waitFor(() => {
      expect(document.querySelector('[data-testid="confirmation-pin-lock-banner"]')?.textContent).toContain(
        'Commande en cours de traitement par Sami',
      )
    })
    expect(phoneText()).toBe('20 222 222')
    expect(mock.nextCalls).toBe(0)
    expect(mock.outcomeBodies[0]).toMatchObject({ orderIds: ['ord-search'] })
    expect(document.body.textContent).not.toContain('Commande reprise par Sami')
    expect((document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps the specific message when a pinned confirm returns a non-lock 409', async () => {
    mock.pulseLostFor = null
    mock.outcomeChanged409 = true
    await openQueue()
    await searchAndPick('20222222', '20 222 222')
    const confirm = document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    await act(async () => {
      confirm.click()
    })
    await waitFor(() => {
      expect(document.body.textContent).toContain('Commande modifiée — rechargée')
    })
    expect(phoneText()).toBe('20 222 222')
    expect(mock.nextCalls).toBe(0)
    expect(document.querySelector('[data-testid="confirmation-pin-lock-banner"]')).toBeNull()
    expect((document.querySelector('[data-testid="confirm-outcome"]') as HTMLButtonElement).disabled).toBe(false)
  })
})
