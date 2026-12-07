import { describe, expect, it } from 'vitest'

import { compareFlowStages, flowGroup, flowRank, stageActiveInMode } from '@afterlead/shared'

import { buildStageFlow, flowStepParts, flowStepTotal } from '@/lib/order-flow-stages'
import type { OrdersCountsResponse, OrderStatusApi } from '@/lib/orders-api'
import type { WorkflowStage } from '@/lib/workflow-api'

const LABELS = { inDelivery: 'In delivery', notReleased: 'Not released', releaseBlocked: 'Blocked', scheduled: 'Scheduled' }

let seq = 0
function stage(
  globalStatus: OrderStatusApi,
  name: string,
  extra: Partial<WorkflowStage> = {},
): WorkflowStage {
  seq += 1
  const base = {
    id: `s${seq}`,
    name,
    description: '',
    color: '#123456',
    globalStatus,
    globalLabel: name,
    position: seq * 10,
    enabled: true,
    isDefault: true,
    modeScope: null,
    orderCount: 0,
    teams: [],
    ...extra,
  }
  const flowLike = { globalStatus, modeScope: base.modeScope }
  return { ...base, group: flowGroup(flowLike), activeInMode: true, ...extra } as WorkflowStage
}

/** The seeded stage set of a tenant, in arbitrary (position) order. */
function seededStages(mode: 'SHELF' | 'PARCEL_ONLY'): WorkflowStage[] {
  const raw: WorkflowStage[] = [
    stage('CANCELLED', 'Annulée'),
    stage('PENDING', 'En attente'),
    stage('RETURN_IN_TRANSIT', 'Retour en cours'),
    stage('POSTPONED', 'Reportée'),
    stage('CONFIRMED', 'Confirmée', { modeScope: 'SHELF' }),
    stage('CONFIRMED', 'À étiqueter', { modeScope: 'PARCEL_ONLY', isDefault: false }),
    stage('AWAITING_STOCK', 'Attente stock'),
    stage('AWAITING_PARCEL', 'Attente colis'),
    stage('PACKING', 'En préparation'),
    stage('READY_TO_SHIP', 'Prêt à expédier'),
    stage('SHIPPED', 'Expédiée'),
    stage('OUT_FOR_DELIVERY', 'En livraison'),
    stage('DELIVERED', 'Livrée'),
    stage('PAID', 'Payée'),
    stage('DELIVERY_FAILED', 'Échec livraison'),
    stage('RETURNED', 'Retournée'),
  ]
  return raw.map((row) => ({
    ...row,
    activeInMode: stageActiveInMode({ globalStatus: row.globalStatus, modeScope: row.modeScope }, mode),
  }))
}

function build(
  stages: WorkflowStage[],
  mode: 'SHELF' | 'PARCEL_ONLY',
  releaseMode: 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL' = 'MANUAL',
  showUnreachable = false,
) {
  return buildStageFlow({
    stages,
    parcelOnly: mode === 'PARCEL_ONLY',
    releaseMode,
    showUnreachable,
    labelOf: (row) => row.name,
    labels: LABELS,
  })
}

const ids = (steps: Array<{ id: string }>) => steps.map((step) => step.id)

describe('canonical flow order', () => {
  it('ranks the SHELF flow as specified', () => {
    const order = ['PENDING', 'POSTPONED', 'CONFIRMED', 'AWAITING_STOCK', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PAID']
    const ranks = order.map((status) => flowRank({ globalStatus: status }))
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    // Failure branch then closing statuses.
    expect(flowRank({ globalStatus: 'DELIVERY_FAILED' })).toBeLessThan(flowRank({ globalStatus: 'RETURN_IN_TRANSIT' }))
    expect(flowRank({ globalStatus: 'RETURN_IN_TRANSIT' })).toBeLessThan(flowRank({ globalStatus: 'RETURNED' }))
  })

  it('ranks the PARCEL_ONLY flow: Awaiting parcel → To label → Ready to ship', () => {
    const toLabel = { globalStatus: 'CONFIRMED', modeScope: 'PARCEL_ONLY' }
    expect(flowRank({ globalStatus: 'POSTPONED' })).toBeLessThan(flowRank({ globalStatus: 'AWAITING_PARCEL' }))
    expect(flowRank({ globalStatus: 'AWAITING_PARCEL' })).toBeLessThan(flowRank(toLabel))
    expect(flowRank(toLabel)).toBeLessThan(flowRank({ globalStatus: 'READY_TO_SHIP' }))
  })

  it('groups statuses Confirmation / Préparation / Expédition / Livraison / Clôture', () => {
    expect(flowGroup({ globalStatus: 'POSTPONED' })).toBe('confirmation')
    expect(flowGroup({ globalStatus: 'AWAITING_STOCK' })).toBe('preparation')
    expect(flowGroup({ globalStatus: 'CONFIRMED', modeScope: 'PARCEL_ONLY' })).toBe('preparation')
    expect(flowGroup({ globalStatus: 'SHIPPED' })).toBe('shipping')
    expect(flowGroup({ globalStatus: 'OUT_FOR_DELIVERY' })).toBe('delivery')
    expect(flowGroup({ globalStatus: 'RETURN_IN_TRANSIT' })).toBe('delivery')
    expect(flowGroup({ globalStatus: 'CANCELLED' })).toBe('closing')
  })

  it('sorts by flow rank then by the merchant position inside one status', () => {
    const a = { globalStatus: 'PENDING', position: 20 }
    const b = { globalStatus: 'PENDING', position: 10 }
    const c = { globalStatus: 'POSTPONED', position: 1 }
    expect([c, a, b].sort(compareFlowStages)).toEqual([b, a, c])
  })
})

describe('orders tabs generated from stages', () => {
  it('SHELF: one tab per shown stage in flow order, In delivery merged', () => {
    const model = build(seededStages('SHELF'), 'SHELF')
    expect(ids(model.strip)).toEqual([
      'pending',
      'rescheduled',
      'notReleased',
      'toPrepare',
      'awaitingStock',
      'toPack',
      'ready',
      'inDelivery',
    ])
    expect(model.more.map((step) => step.label)).toEqual([
      'Livrée',
      'Échec livraison',
      'Retour en cours',
      'Payée',
      'Retournée',
      'Annulée',
    ])
    expect(ids(model.filters)).toEqual(['scheduled', 'releaseBlocked'])
  })

  it('PARCEL_ONLY: Awaiting parcel → To label → Ready, no shelf-only tabs', () => {
    const model = build(seededStages('PARCEL_ONLY'), 'PARCEL_ONLY')
    expect(ids(model.strip)).toEqual(['pending', 'rescheduled', 'awaitingParcel', 'toLabel', 'ready', 'inDelivery'])
    expect(model.strip.find((step) => step.id === 'toLabel')!.label).toBe('À étiqueter')
  })

  it('a hidden (not shown) stage produces no tab or card; its orders stay under All', () => {
    const stages = seededStages('SHELF').map((row) =>
      row.globalStatus === 'POSTPONED' || row.globalStatus === 'DELIVERED' ? { ...row, enabled: false } : row,
    )
    const model = build(stages, 'SHELF')
    expect(ids(model.strip)).not.toContain('rescheduled')
    expect(model.more.map((step) => step.label)).not.toContain('Livrée')
  })

  it('tabs show the (renamed) stage name, not a hardcoded label', () => {
    const stages = seededStages('SHELF').map((row) => (row.globalStatus === 'PACKING' ? { ...row, name: 'Emballage' } : row))
    expect(build(stages, 'SHELF').strip.find((step) => step.id === 'toPack')!.label).toBe('Emballage')
  })

  it('the Not released split disappears when the warehouse releases automatically', () => {
    const model = build(seededStages('SHELF'), 'SHELF', 'AUTO_ON_CONFIRM')
    expect(ids(model.strip)).not.toContain('notReleased')
    expect(ids(model.strip)).toContain('toPrepare')
  })

  it('Blocked and Not released are flagged as filters, not stages', () => {
    const model = build(seededStages('SHELF'), 'SHELF')
    expect(model.filters.every((step) => step.isFilter)).toBe(true)
    expect(model.strip.find((step) => step.id === 'notReleased')!.isFilter).toBe(true)
    expect(model.strip.find((step) => step.id === 'toPack')!.isFilter).toBeUndefined()
  })

  it('Unreachable only appears when call outcome rules use it', () => {
    const stages = [...seededStages('SHELF'), stage('UNREACHABLE', 'Injoignable')]
    expect(ids(build(stages, 'SHELF').strip)).not.toContain('unreachable')
    expect(ids(build(stages, 'SHELF', 'MANUAL', true).strip)).toContain('unreachable')
  })

  it('a status with two shown stages gets one tab per stage, filtered by stage', () => {
    const stages = [...seededStages('SHELF'), stage('PACKING', 'Emballage VIP', { isDefault: false })]
    const packing = build(stages, 'SHELF').strip.filter((step) => step.ui === 'toPack' || step.stageId)
    expect(packing.map((step) => step.label)).toEqual(['En préparation', 'Emballage VIP'])
    expect(packing.every((step) => step.stageId)).toBe(true)
  })

  it('the WMS toggle is not an input: the model only depends on the reservation mode', () => {
    // buildStageFlow has no WMS parameter; same stages + mode always give the same tabs.
    const a = build(seededStages('SHELF'), 'SHELF')
    const b = build(seededStages('SHELF'), 'SHELF')
    expect(ids(a.strip)).toEqual(ids(b.strip))
  })
})

describe('In delivery tab', () => {
  const counts = (byStatus: Partial<Record<OrderStatusApi, number>>): OrdersCountsResponse => ({
    all: 0,
    returns: 0,
    byStatus: byStatus as Record<OrderStatusApi, number>,
  })

  it('counts Shipped + Out for delivery and exposes both counts for the tooltip', () => {
    const model = build(seededStages('SHELF'), 'SHELF')
    const tab = model.strip.find((step) => step.id === 'inDelivery')!
    const data = counts({ SHIPPED: 3, OUT_FOR_DELIVERY: 5 })
    expect(flowStepTotal(data, tab)).toBe(8)
    expect(flowStepParts(data, tab)).toEqual([
      { label: 'Expédiée', count: 3 },
      { label: 'En livraison', count: 5 },
    ])
  })

  it('only covers the shown one when the other is hidden', () => {
    const stages = seededStages('SHELF').map((row) => (row.globalStatus === 'SHIPPED' ? { ...row, enabled: false } : row))
    const tab = build(stages, 'SHELF').strip.find((step) => step.id === 'inDelivery')!
    expect(tab.flow!.statuses).toEqual(['OUT_FOR_DELIVERY'])
    expect(flowStepTotal(counts({ SHIPPED: 3, OUT_FOR_DELIVERY: 5 }), tab)).toBe(5)
  })
})

describe('« Programmées » (livrer plus tard)', () => {
  const counts = (over: Partial<OrdersCountsResponse>): OrdersCountsResponse => ({
    all: 0,
    returns: 0,
    byStatus: { CONFIRMED: 10 } as Record<OrderStatusApi, number>,
    ...over,
  })

  it('held orders count under « Programmées », not under « À étiqueter » (parcel) nor « Non transmises »', () => {
    const parcel = build(seededStages('PARCEL_ONLY'), 'PARCEL_ONLY')
    const toLabel = parcel.strip.find((step) => step.id === 'toLabel')!
    const scheduled = parcel.filters.find((step) => step.id === 'scheduled')!
    const data = counts({ scheduled: 3 })
    expect(toLabel.flow!.scheduled).toBe('0')
    expect(flowStepTotal(data, toLabel)).toBe(7)
    expect(flowStepTotal(data, scheduled)).toBe(3)
    expect(scheduled.isFilter).toBe(true)

    const shelf = build(seededStages('SHELF'), 'SHELF')
    const notReleased = shelf.strip.find((step) => step.id === 'notReleased')!
    expect(flowStepTotal(counts({ scheduled: 3, confirmedUnreleased: 2 }), notReleased)).toBe(2)
  })
})
