// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'

import type { ConfirmationOrderCard } from '@/lib/confirmation-api'

import { CallHistoryCard } from './ConfirmationQueuePage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function render(order: Partial<ConfirmationOrderCard>) {
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <CallHistoryCard order={{ attempts: [], history: { count: 0, returnRate: 0, highRisk: false, items: [] }, ...order } as ConfirmationOrderCard} />,
    )
  })
  return host.querySelector('[data-testid="call-history"]')!
}

describe('CallHistoryCard (right column « Historique »)', () => {
  it('first contact: no attempts and no previous order', () => {
    const card = render({})
    expect(card.querySelectorAll('li')).toHaveLength(0)
    expect(card.textContent).toMatch(/Premier contact|First contact|firstContact/)
  })

  it('lists the attempts (newest first) then the previous orders of the same number', () => {
    const card = render({
      attempts: [
        { id: 'a1', outcome: 'busy', reason: null, callbackAt: null, createdAt: '2026-12-01T10:00:00Z', agentName: 'Sami' },
        { id: 'a2', outcome: 'no_answer', reason: null, callbackAt: null, createdAt: '2026-12-05T15:40:00Z', agentName: 'Dali' },
      ],
      history: {
        count: 1,
        returnRate: 0,
        highRisk: false,
        items: [{ id: 'o1', externalNumber: '1031', status: 'DELIVERED', total: 49.95, currency: 'TND', createdAt: '2026-11-12T09:00:00Z' }],
      },
    })
    const rows = [...card.querySelectorAll('li')].map((li) => li.textContent ?? '')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Dali')
    expect(rows[1]).toContain('Sami')
    expect(rows[2]).toContain('1031')
    expect(rows[2]).toContain('49,950')
  })
})
