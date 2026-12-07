import { compareFlowStages, flowGroup, IN_DELIVERY_STATUSES, type FlowGroup } from '@afterlead/shared'

import { flowStepCount } from '@/lib/order-flow'
import {
  RELEASE_BLOCKED_TAB,
  SCHEDULED_TAB,
  type OrderFlowTabDef,
  type OrderFlowTabId,
  type WarehouseReleaseModeUi,
} from '@/lib/order-flow-tabs'
import type { OrderStatusApi, OrdersCountsResponse } from '@/lib/orders-api'
import { API_TO_UI_STATUS } from '@/lib/orders-api'
import type { WorkflowStage } from '@/lib/workflow-api'

/**
 * Orders tabs and Home cards, generated from the merchant's stage list (Settings › Order workflow):
 * only enabled stages of the current reservation mode, in the canonical flow order.
 * One stage = one tab, except « In delivery » (Shipped + Out for delivery, counts shown in its tooltip).
 * « Not released » (a release split of the confirmed stage), « Blocked » and « Late » are FILTERS, not stages.
 */

export type FlowStep = {
  id: string
  label: string
  /** Set when the tab filters by one stage (a status that has several shown stages, or a « More » stage). */
  stageId: string | null
  /** UI status id (URL `status=`). */
  ui: string
  color: string
  /** Status-level filter (statuses, release split…). Null for stage-level tabs. */
  flow: OrderFlowTabDef | null
  group: FlowGroup
  /** Stages behind the tab (for the Settings link / tooltip). */
  stageIds: string[]
  /** Sub-counts shown in the tooltip (In delivery). */
  tipParts?: Array<{ label: string; statuses: OrderStatusApi[] }>
  /** A filter on top of the stages (Not released, Blocked), labelled as such in the UI. */
  isFilter?: boolean
}

export type FlowModel = {
  /** Primary tabs: confirmation → preparation → shipping (+ the merged In delivery tab). */
  strip: FlowStep[]
  /** « More » menu: every other shown stage, in flow order. */
  more: FlowStep[]
  /** Filters shown after the stages (Scheduled, Blocked). */
  filters: FlowStep[]
  /** Every status-level definition addressable from the URL (strip, filters). */
  defs: OrderFlowTabDef[]
}

export type FlowLabels = {
  inDelivery: string
  notReleased: string
  releaseBlocked: string
  scheduled: string
}

/** Statuses carried by the primary strip; every other shown stage lives under « More ». */
const STRIP_TAB: Partial<Record<OrderStatusApi, OrderFlowTabId | 'pending' | 'rescheduled' | 'unreachable'>> = {
  PENDING: 'pending',
  POSTPONED: 'rescheduled',
  UNREACHABLE: 'unreachable',
  AWAITING_PARCEL: 'awaitingParcel',
  AWAITING_STOCK: 'awaitingStock',
  PACKING: 'toPack',
  READY_TO_SHIP: 'ready',
}

const STRIP_STATUSES = new Set<string>([
  ...Object.keys(STRIP_TAB),
  'CONFIRMED',
  ...IN_DELIVERY_STATUSES,
])

type BuildArgs = {
  stages: readonly WorkflowStage[]
  parcelOnly: boolean
  releaseMode: WarehouseReleaseModeUi
  showUnreachable: boolean
  labelOf: (stage: WorkflowStage) => string
  labels: FlowLabels
}

function stageStep(stage: WorkflowStage, label: string): FlowStep {
  return {
    id: stage.id,
    label,
    stageId: stage.id,
    ui: API_TO_UI_STATUS[stage.globalStatus] ?? 'all',
    color: stage.color,
    flow: null,
    group: flowGroup(stage),
    stageIds: [stage.id],
  }
}

export function buildStageFlow(args: BuildArgs): FlowModel {
  const { stages, parcelOnly, releaseMode, showUnreachable, labelOf, labels } = args
  const shown = stages
    .filter((stage) => stage.enabled && stage.activeInMode)
    .sort(compareFlowStages)

  const byStatus = new Map<OrderStatusApi, WorkflowStage[]>()
  for (const stage of shown) {
    const list = byStatus.get(stage.globalStatus) ?? []
    list.push(stage)
    byStatus.set(stage.globalStatus, list)
  }

  const strip: FlowStep[] = []
  const defs: OrderFlowTabDef[] = []
  let inDeliveryDone = false

  for (const stage of shown) {
    const status = stage.globalStatus
    if (!STRIP_STATUSES.has(status)) continue
    if (status === 'UNREACHABLE' && !showUnreachable) continue
    const peers = byStatus.get(status) ?? []

    if ((IN_DELIVERY_STATUSES as readonly string[]).includes(status)) {
      if (inDeliveryDone) continue
      inDeliveryDone = true
      const parts = IN_DELIVERY_STATUSES.flatMap((s) => {
        const rows = byStatus.get(s)
        return rows?.length ? [{ label: labelOf(rows[0]!), statuses: [s] as OrderStatusApi[] }] : []
      })
      const def: OrderFlowTabDef = {
        id: 'inDelivery',
        label: labels.inDelivery,
        statuses: parts.flatMap((part) => part.statuses),
      }
      defs.push(def)
      strip.push({
        id: 'inDelivery',
        label: labels.inDelivery,
        stageId: null,
        ui: 'inDelivery',
        color: '',
        flow: def,
        group: 'shipping',
        stageIds: IN_DELIVERY_STATUSES.flatMap((s) => (byStatus.get(s) ?? []).map((row) => row.id)),
        tipParts: parts,
      })
      continue
    }

    // Several shown stages on one status: each stage is its own tab (filtered by stage).
    if (peers.length > 1) {
      strip.push(stageStep(stage, labelOf(stage)))
      continue
    }

    if (status === 'CONFIRMED') {
      const group = flowGroup(stage)
      if (parcelOnly) {
        const def: OrderFlowTabDef = {
          id: 'toLabel',
          label: labelOf(stage),
          statuses: ['CONFIRMED'],
          flowStep: 'toLabel',
          scheduled: '0',
        }
        defs.push(def)
        strip.push({ id: 'toLabel', label: def.label!, stageId: null, ui: 'toLabel', color: '', flow: def, group, stageIds: [stage.id] })
        continue
      }
      if (releaseMode !== 'AUTO_ON_CONFIRM') {
        const notReleased: OrderFlowTabDef = {
          id: 'notReleased',
          label: labels.notReleased,
          statuses: ['CONFIRMED'],
          released: '0',
        }
        defs.push(notReleased)
        strip.push({
          id: 'notReleased',
          label: labels.notReleased,
          stageId: null,
          ui: 'notReleased',
          color: '',
          flow: notReleased,
          group,
          stageIds: [stage.id],
          isFilter: true,
        })
      }
      const toPrepare: OrderFlowTabDef = { id: 'toPrepare', label: labelOf(stage), statuses: ['CONFIRMED'], released: '1' }
      defs.push(toPrepare)
      strip.push({ id: 'toPrepare', label: toPrepare.label!, stageId: null, ui: 'toPrepare', color: '', flow: toPrepare, group, stageIds: [stage.id] })
      continue
    }

    const id = STRIP_TAB[status]!
    const def: OrderFlowTabDef = { id, label: labelOf(stage), statuses: [status] }
    defs.push(def)
    strip.push({ id, label: def.label!, stageId: null, ui: id, color: '', flow: def, group: flowGroup(stage), stageIds: [stage.id] })
  }

  const more = shown
    .filter((stage) => !STRIP_STATUSES.has(stage.globalStatus))
    .map((stage) => stageStep(stage, labelOf(stage)))

  const blocked: FlowStep = {
    id: RELEASE_BLOCKED_TAB.id,
    label: labels.releaseBlocked,
    stageId: null,
    ui: RELEASE_BLOCKED_TAB.id,
    color: '',
    flow: { ...RELEASE_BLOCKED_TAB, label: labels.releaseBlocked },
    group: 'preparation',
    stageIds: [],
    isFilter: true,
  }
  defs.push(blocked.flow!)
  const scheduled: FlowStep = {
    id: SCHEDULED_TAB.id,
    label: labels.scheduled,
    stageId: null,
    ui: SCHEDULED_TAB.id,
    color: '',
    flow: { ...SCHEDULED_TAB, label: labels.scheduled },
    group: 'preparation',
    stageIds: [],
    isFilter: true,
  }
  defs.push(scheduled.flow!)

  return { strip, more, filters: [scheduled, blocked], defs }
}

/** Count behind a step, from `/orders/counts` (or the Home attention counts, same shape). */
export function flowStepTotal(counts: OrdersCountsResponse | null | undefined, step: FlowStep): number {
  if (!counts) return 0
  if (step.stageId) return counts.byStage?.[step.stageId] ?? 0
  const flow = step.flow
  if (!flow) return 0
  if (flow.releaseBlocked) return counts.releaseBlocked ?? 0
  if (flow.scheduled === '1') return counts.scheduled ?? 0
  if (flow.released === '0') return counts.confirmedUnreleased ?? 0
  if (flow.released === '1') return counts.confirmedReleased ?? 0
  if (flow.flowStep) return flowStepCount(counts, flow.flowStep)
  return flow.statuses.reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0)
}

/** Per-part counts for a merged tab tooltip (In delivery: Shipped + Out for delivery). */
export function flowStepParts(
  counts: OrdersCountsResponse | null | undefined,
  step: FlowStep,
): Array<{ label: string; count: number }> {
  return (step.tipParts ?? []).map((part) => ({
    label: part.label,
    count: counts ? part.statuses.reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0) : 0,
  }))
}
