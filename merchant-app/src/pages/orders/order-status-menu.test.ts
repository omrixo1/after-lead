import { describe, expect, it } from 'vitest'

import type { WorkflowStage } from '@/lib/workflow-api'
import type { OrderAction } from '@/pages/orders/order-actions'
import { buildNextStatuses } from '@/pages/orders/order-status-menu'

function stage(id: string, globalStatus: WorkflowStage['globalStatus'], isDefault = true, color = '#123456'): WorkflowStage {
  return {
    id,
    name: id,
    description: '',
    color,
    globalStatus,
    globalLabel: globalStatus,
    position: 0,
    enabled: true,
    isDefault,
    modeScope: null,
    group: 'other',
    activeInMode: true,
    orderCount: 0,
    teams: [],
  }
}

const confirm: OrderAction = { id: 'confirm', label: 'Confirm', icon: 'check', toStatus: 'CONFIRMED' }
const cancel: OrderAction = { id: 'cancel', label: 'Cancel', icon: 'x', toStatus: 'CANCELLED', destructive: true, needsDialog: 'reason' }
const view: OrderAction = { id: 'view', label: 'View', icon: 'eye' }
const packing: OrderAction = { id: 'send_packing', label: 'Pack', icon: 'package' }

const stages = [
  stage('pending', 'PENDING'),
  stage('called-once', 'PENDING', false),
  stage('confirmed', 'CONFIRMED'),
  stage('confirmed-vip', 'CONFIRMED', false),
  stage('cancelled', 'CANCELLED'),
  stage('packing', 'PACKING'),
]

const build = (current: WorkflowStage['globalStatus'], currentStageId: string | null, actions: OrderAction[]) =>
  buildNextStatuses({
    current,
    currentStageId,
    actions,
    stages,
    stageLabel: (s) => `stage:${s.name}`,
    statusLabel: (s) => `status:${s}`,
  })

describe('buildNextStatuses', () => {
  it('lists allowed transitions with stage labels, colours and hints, then custom stages', () => {
    const entries = build('PENDING', 'pending', [confirm, cancel, view])
    expect(entries.map((e) => [e.kind, e.status, e.label, e.hint])).toEqual([
      ['action', 'CONFIRMED', 'stage:confirmed', 'ordersUi.next.hint.confirm'],
      ['action', 'CANCELLED', 'stage:cancelled', 'ordersUi.next.hint.cancel'],
      ['move', 'PENDING', 'stage:called-once', 'ordersUi.next.hint.sameStatus'],
      ['move', 'CONFIRMED', 'stage:confirmed-vip', 'ordersUi.next.hint.customStage'],
    ])
    expect(entries[1]?.destructive).toBe(true)
    expect(entries[0]?.color).toBe('#123456')
  })

  it('uses parcel hint for Confirmée when reservationMode is PARCEL_ONLY', () => {
    const entries = buildNextStatuses({
      current: 'PENDING',
      currentStageId: 'pending',
      actions: [confirm],
      stages,
      stageLabel: (s) => `stage:${s.name}`,
      statusLabel: (s) => `status:${s}`,
      reservationMode: 'PARCEL_ONLY',
    })
    expect(entries[0]?.hint).toBe('ordersUi.next.hint.confirmParcel')
  })

  it('drops actions whose target is not in the workflow graph', () => {
    const shipped: OrderAction = { id: 'mark_delivered', label: 'Delivered', icon: 'check', toStatus: 'DELIVERED' }
    expect(build('PENDING', 'pending', [shipped])).toEqual([
      expect.objectContaining({ kind: 'move', stageId: 'called-once' }),
    ])
  })

  it('maps station actions to their implied status and never offers station stages as moves', () => {
    const entries = build('CONFIRMED', 'confirmed', [packing])
    expect(entries.map((e) => [e.kind, e.status])).toEqual([
      ['action', 'PACKING'],
      ['move', 'CONFIRMED'],
    ])
  })

  it('does not offer the default stage of the current status when the order has no stage', () => {
    const entries = build('PENDING', null, [])
    expect(entries.map((e) => e.key)).toEqual(['move:called-once'])
  })
})
