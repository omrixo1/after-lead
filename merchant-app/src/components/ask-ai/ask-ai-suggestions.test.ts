import { describe, expect, it } from 'vitest'

import {
  filterHistoryByQuery,
  groupHistoryByPeriod,
  historyPeriod,
  pickSuggestions,
} from './ask-ai-suggestions'

describe('ask-ai suggestions helpers', () => {
  it('pickSuggestions returns 3 role-aware items', () => {
    const agent = pickSuggestions({ count: 3, role: 'AGENT', seed: 2 })
    expect(agent).toHaveLength(3)
    expect(agent.every((s) => !s.roles || s.roles.includes('AGENT'))).toBe(true)

    const owner = pickSuggestions({
      count: 3,
      role: 'OWNER',
      path: '/app/finance',
      seed: 3,
    })
    expect(owner.some((s) => s.id === 'financeSnap' || s.pathHints?.some((h) => h.includes('finance')))).toBe(
      true,
    )
  })

  it('filters suggestions by AI scopes (no finance for agents)', () => {
    const agent = pickSuggestions({
      count: 10,
      role: 'AGENT',
      seed: 1,
      scopes: {
        help: true,
        orders: 'mine',
        productsStock: true,
        analytics: 'mine',
        finance: false,
      },
    })
    expect(agent.every((s) => s.id !== 'financeSnap')).toBe(true)
    expect(agent.some((s) => s.scope === 'orders' || s.scope === 'productsStock')).toBe(
      true,
    )
  })

  it('shuffle excludes previous ids', () => {
    const first = pickSuggestions({ count: 3, seed: 1 })
    const second = pickSuggestions({
      count: 3,
      seed: 2,
      excludeIds: first.map((s) => s.id),
    })
    const overlap = second.filter((s) => first.some((f) => f.id === s.id))
    expect(overlap.length).toBeLessThan(3)
  })

  it('groups history by period', () => {
    const now = new Date('2026-10-24T15:00:00Z')
    expect(historyPeriod(now.toISOString(), now)).toBe('today')
    const y = new Date(now)
    y.setDate(y.getDate() - 1)
    expect(historyPeriod(y.toISOString(), now)).toBe('yesterday')
    const grouped = groupHistoryByPeriod(
      [
        { updatedAt: now.toISOString() },
        { updatedAt: y.toISOString() },
      ],
      now,
    )
    expect(grouped.today).toHaveLength(1)
    expect(grouped.yesterday).toHaveLength(1)
  })

  it('filters history by query', () => {
    const rows = [
      { title: 'Résumé journée' },
      { title: 'Stock bas SKU' },
    ]
    expect(filterHistoryByQuery(rows, 'stock')).toHaveLength(1)
    expect(filterHistoryByQuery(rows, '')).toHaveLength(2)
  })
})
