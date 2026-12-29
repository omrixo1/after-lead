import {
  buildOrderTimelineItems,
  collapseTimelineItems,
  countTimelineFilters,
  filterTimelineItems,
  paginateTimeline,
  parseStatusSourceReason,
} from './order-timeline'

describe('order-timeline', () => {
  it('parses machine status reasons into sourceUi', () => {
    expect(parseStatusSourceReason('table:PENDING→CONFIRMED')).toEqual({
      sourceUi: 'list',
      fromStatus: 'PENDING',
      toStatus: 'CONFIRMED',
      isMachine: true,
    })
    expect(parseStatusSourceReason('drawer:CONFIRMED→SHIPPED').sourceUi).toBe('drawer')
    expect(parseStatusSourceReason('Client absent').isMachine).toBe(false)
  })

  it('dedupes shipment status against status history', () => {
    const at = '2026-12-01T10:00:00.000Z'
    const items = buildOrderTimelineItems({
      statusHistory: [
        {
          id: 'h1',
          fromStatus: 'READY_TO_SHIP',
          toStatus: 'SHIPPED',
          actorUserId: 'u1',
          actorName: 'Dali',
          reason: 'table:READY_TO_SHIP→SHIPPED',
          reasonCode: null,
          createdAt: at,
        },
      ],
      confirmationAttempts: [],
      stockMovements: [],
      shipmentEvents: [
        {
          at,
          kind: 'status',
          label: 'Expédiée',
          status: 'SHIPPED',
        },
      ],
      activityNotes: [],
    })
    expect(items.filter((i) => i.toStatus === 'SHIPPED')).toHaveLength(1)
    expect(items[0]!.sourceUi).toBe('list')
  })

  it('collapses identical consecutive actions within 10 minutes', () => {
    const items = collapseTimelineItems([
      {
        id: 'a',
        at: '2026-12-01T10:05:00.000Z',
        filter: 'shipping',
        kind: 'label_printed',
        icon: 'printer',
        actorName: 'Dali',
        actorUserId: 'u1',
        summaryKey: 'orderDrawer.timeline.labelPrinted',
        summaryParams: {},
        fallback: 'print',
        count: 1,
      },
      {
        id: 'b',
        at: '2026-12-01T10:00:00.000Z',
        filter: 'shipping',
        kind: 'label_printed',
        icon: 'printer',
        actorName: 'Dali',
        actorUserId: 'u1',
        summaryKey: 'orderDrawer.timeline.labelPrinted',
        summaryParams: {},
        fallback: 'print',
        count: 1,
      },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]!.count).toBe(2)
  })

  it('attaches stock lines under a nearby status event', () => {
    const items = buildOrderTimelineItems({
      statusHistory: [
        {
          id: 'h1',
          fromStatus: 'CONFIRMED',
          toStatus: 'PACKING',
          actorUserId: 'u1',
          actorName: 'Sara',
          reason: null,
          reasonCode: null,
          createdAt: '2026-12-01T12:00:00.000Z',
        },
      ],
      confirmationAttempts: [],
      stockMovements: [
        {
          id: 'm1',
          type: 'RESERVE',
          qty: -3,
          actorUserId: 'u1',
          actorName: 'Sara',
          createdAt: '2026-12-01T12:01:00.000Z',
          warehouse: { name: 'Entrepôt principal', code: 'TN' },
          variant: { title: 'Ski Wax', sku: 'SW' },
        },
      ],
      shipmentEvents: [],
      activityNotes: [],
    })
    expect(items).toHaveLength(1)
    expect(items[0]!.stockLines?.[0]).toMatchObject({
      qty: -3,
      label: 'Ski Wax',
      warehouse: 'Entrepôt principal',
    })
  })

  it('keeps same-status fee edits and annotates who', () => {
    const items = buildOrderTimelineItems({
      statusHistory: [
        {
          id: 'h-fee',
          fromStatus: 'PENDING',
          toStatus: 'PENDING',
          actorUserId: 'u2',
          actorName: 'Tasnim',
          reason: 'Frais de livraison 7,000 → 0,000 TND',
          reasonCode: 'shippingFeeChanged',
          reasonParams: { changeSource: 'queue' },
          createdAt: '2026-12-29T10:12:00.000Z',
        },
        {
          id: 'h-cancel',
          fromStatus: 'PENDING',
          toStatus: 'CANCELLED',
          actorUserId: 'u1',
          actorName: 'Saif Ben Ammar',
          reason: 'fake_number',
          reasonCode: null,
          reasonParams: { changeSource: 'queue', outcome: 'fake_number' },
          createdAt: '2026-12-29T09:12:00.000Z',
        },
      ],
      confirmationAttempts: [],
      stockMovements: [],
      shipmentEvents: [],
      activityNotes: [],
    })
    const fee = items.find((i) => i.id === 'status:h-fee')
    expect(fee?.kind).toBe('order_edit')
    expect(fee?.actorName).toBe('Tasnim')
    const cancel = items.find((i) => i.id === 'status:h-cancel')
    expect(cancel?.summaryParams).toMatchObject({
      whoKind: 'member',
      actor: 'Saif Ben Ammar',
      reason: 'fake_number',
      toStatus: 'CANCELLED',
    })
  })

  it('filters and paginates with cursor', () => {
    const base = Array.from({ length: 5 }, (_, i) => ({
      id: `n${i}`,
      at: `2026-12-0${5 - i}T10:00:00.000Z`,
      filter: (i % 2 === 0 ? 'note' : 'call') as 'note' | 'call',
      kind: 'note',
      icon: 'note' as const,
      actorName: null,
      actorUserId: null,
      summaryKey: 'x',
      summaryParams: {},
      fallback: 'x',
    }))
    const notes = filterTimelineItems(base, 'note')
    expect(notes.every((n) => n.filter === 'note')).toBe(true)
    const counts = countTimelineFilters(base)
    expect(counts.all).toBe(5)
    expect(counts.note).toBe(3)
    const page1 = paginateTimeline(base, { take: 2 })
    expect(page1.items).toHaveLength(2)
    expect(page1.nextCursor).toBeTruthy()
    const page2 = paginateTimeline(base, { take: 2, cursor: page1.nextCursor })
    expect(page2.items[0]!.id).not.toBe(page1.items[0]!.id)
  })
})
