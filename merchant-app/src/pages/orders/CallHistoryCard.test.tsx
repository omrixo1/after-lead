// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => null }))

import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { CustomerHistoryLine } from './CustomerHistoryLine'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function render(order: Partial<ConfirmationOrderCard>) {
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
        <CustomerHistoryLine
          order={
            {
              id: 'cur',
              phone: '20111222',
              phoneE164: '+21620111222',
              attempts: [],
              history: { ready: true, count: 0, returnRate: 0, highRisk: false, items: [] },
              ...order,
            } as ConfirmationOrderCard
          }
        />
        </MemoryRouter>
      </QueryClientProvider>,
    )
  })
  return host.querySelector('[data-testid="customer-history"]')!
}

describe('CustomerHistoryLine', () => {
  it('shows a one-line skeleton while history is not ready', () => {
    const line = render({
      history: { ready: false, count: 0, returnRate: 0, highRisk: false, items: [] },
    })
    expect(line.querySelector('.skeleton-bar, [class*="skeleton"]') || line.textContent === '').toBeTruthy()
    expect(line.textContent).not.toMatch(/Nouveau client|New customer/)
  })

  it('first contact: « Nouveau client » verdict + sentence, no history link', () => {
    const line = render({})
    expect(line.querySelector('[data-verdict="new"]')).toBeTruthy()
    expect(line.textContent).toMatch(/Nouveau client|New customer/)
    expect(line.textContent).not.toMatch(/Historique ›|History ›/)
  })

  it('risk verdict with stats, and opens previous orders', () => {
    const line = render({
      history: {
        ready: true,
        count: 2,
        delivered: 1,
        returned: 1,
        refused: 0,
        lastCallAt: '2026-12-05T15:40:00Z',
        returnRate: 50,
        highRisk: true,
        items: [
          {
            id: 'o1',
            externalNumber: '1031',
            status: 'DELIVERED',
            total: 49.95,
            currency: 'TND',
            createdAt: '2026-11-12T09:00:00Z',
            carrierStatusRaw: 'Livré',
          },
          {
            id: 'o2',
            externalNumber: '990',
            status: 'RETURNED',
            total: 30,
            currency: 'TND',
            createdAt: '2026-10-01T09:00:00Z',
            carrierStatusRaw: 'Retour',
          },
        ],
      },
    })
    expect(line.querySelector('[data-verdict="risk"]')).toBeTruthy()
    expect(line.textContent).toContain('2')
    expect(line.textContent).toMatch(/livrée|delivered/)
    const see = [...line.querySelectorAll('button')].find((b) => /Historique|History/.test(b.textContent ?? ''))
    expect(see).toBeTruthy()
    act(() => {
      see!.click()
    })
    expect(document.body.textContent).toContain('1031')
    expect(document.body.textContent).toContain('Livré')
  })

  it('probable duplicate: verdict, age sentence and a link to the other order with its status', () => {
    const line = render({
      probableDuplicate: true,
      phoneOrdersIn48h: { count: 2, others: [{ id: 'prev-48h', externalNumber: '1003' }] },
      history: {
        ready: true,
        count: 1,
        returnRate: 0,
        highRisk: false,
        items: [
          {
            id: 'prev-48h',
            externalNumber: '1003',
            status: 'CANCELLED',
            total: 49.95,
            currency: 'TND',
            createdAt: new Date(Date.now() - 6 * 3_600_000).toISOString(),
          },
        ],
      },
    })
    expect(line.querySelector('[data-verdict="duplicate"]')).toBeTruthy()
    expect(line.querySelector('[data-testid="customer-history-sentence"]')?.textContent).toMatch(/6 h/)
    expect(line.querySelector('[data-testid="customer-dup-link"]')?.textContent).toMatch(/1003/)
  })
})
