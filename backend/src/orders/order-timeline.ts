/**
 * Merged order Historique feed: status, confirmation, stock, shipment, activity notes.
 * Pure helpers — unit-tested; OrdersService loads the raw rows.
 */

import { classifyHistoryActor, historyReasonText } from './history-actor'

export type TimelineFilter = 'all' | 'status' | 'call' | 'shipping' | 'stock' | 'note'

export type TimelineIcon =
  | 'status'
  | 'phone'
  | 'printer'
  | 'truck'
  | 'box'
  | 'note'
  | 'carrier'

export type TimelineChip = {
  kind: 'manifest' | 'tracking' | 'order'
  label: string
  copyValue: string
}

export type TimelineStockLine = {
  qty: number
  label: string
  warehouse: string | null
}

export type TimelineSourceUi = 'list' | 'drawer' | 'bulk' | 'queue' | 'system' | null

export type OrderTimelineItem = {
  id: string
  at: string
  filter: Exclude<TimelineFilter, 'all'>
  kind: string
  icon: TimelineIcon
  actorName: string | null
  actorUserId: string | null
  /** i18n key `orderDrawer.timeline.*` (client) — fallback sentence in `fallback`. */
  summaryKey: string
  summaryParams: Record<string, string | number | boolean | null>
  fallback: string
  fromStatus?: string | null
  toStatus?: string | null
  sourceUi?: TimelineSourceUi
  chips?: TimelineChip[]
  stockLines?: TimelineStockLine[]
  count?: number
  noteBody?: string | null
  carrier?: 'shipper' | 'intigo' | null
}

export type TimelineRawStatus = {
  id: string
  fromStatus: string | null
  toStatus: string
  actorUserId: string | null
  actorName: string | null
  reason: string | null
  reasonCode: string | null
  reasonParams?: unknown
  createdAt: string
}

export type TimelineRawAttempt = {
  id: string
  outcome: string
  reason: string | null
  callbackAt: string | null
  nextStatus: string | null
  agentUserId: string
  agentName: string
  handleTimeMs: number | null
  createdAt: string
  /** 1-based attempt index among contact attempts (optional). */
  attemptIndex?: number | null
}

export type TimelineRawMovement = {
  id: string
  type: string
  qty: number
  actorUserId: string | null
  actorName: string | null
  createdAt: string
  warehouse: { name: string | null; code: string | null } | null
  variant: { title: string | null; sku: string | null } | null
}

export type TimelineRawShipment = {
  at: string
  kind: string
  label: string
  detail?: string | null
  status?: string
  code?: string
  count?: number
  tracking?: string
}

export type TimelineRawActivity = {
  id: string
  occurredAt: string
  action: string
  actorUserId: string | null
  actorName: string | null
  description: string
  summaryKey: string | null
  summaryParams: Record<string, unknown> | null
  metadata?: unknown
}

const COLLAPSE_MS = 10 * 60_000
const DEDUPE_MS = 2 * 60_000

const SHIPPING_STATUSES = new Set([
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RETURN_IN_TRANSIT',
  'RETURNED',
  'DELIVERY_FAILED',
  'PARTIALLY_DELIVERED',
  'LOST',
])

/** `table:PENDING→CONFIRMED` / `drawer:…` system reasons. */
const SOURCE_REASON_RE =
  /^(table|drawer|bulk|queue|system|webhook|carrier|scheduler):([A-Z_]+)→([A-Z_]+)$/i

export function parseStatusSourceReason(reason: string | null | undefined): {
  sourceUi: TimelineSourceUi
  fromStatus: string | null
  toStatus: string | null
  isMachine: boolean
} {
  if (!reason) return { sourceUi: null, fromStatus: null, toStatus: null, isMachine: false }
  const m = reason.trim().match(SOURCE_REASON_RE)
  if (!m) return { sourceUi: null, fromStatus: null, toStatus: null, isMachine: false }
  const raw = m[1]!.toLowerCase()
  const sourceUi: TimelineSourceUi =
    raw === 'table'
      ? 'list'
      : raw === 'drawer'
        ? 'drawer'
        : raw === 'bulk'
          ? 'bulk'
          : raw === 'queue'
            ? 'queue'
            : raw === 'system' || raw === 'scheduler' || raw === 'webhook' || raw === 'carrier'
              ? 'system'
              : null
  return {
    sourceUi,
    fromStatus: m[2]!.toUpperCase(),
    toStatus: m[3]!.toUpperCase(),
    isMachine: true,
  }
}

function formatCallDuration(ms: number | null | undefined): string | null {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return null
  const totalSec = Math.round(ms / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (min <= 0) return `${sec} s`
  return `${min} min ${String(sec).padStart(2, '0')}`
}

function warehouseLabel(w: TimelineRawMovement['warehouse']): string | null {
  if (!w) return null
  return w.name?.trim() || w.code?.trim() || null
}

function variantLabel(v: TimelineRawMovement['variant']): string {
  return v?.title?.trim() || v?.sku?.trim() || '—'
}

function collapseKey(item: OrderTimelineItem): string {
  return [
    item.actorUserId ?? item.actorName ?? '',
    item.kind,
    item.toStatus ?? '',
    item.summaryKey,
    item.chips?.[0]?.copyValue ?? '',
  ].join('|')
}

/**
 * Collapse identical consecutive actions by the same actor within 10 minutes
 * into one line with `count`.
 */
export function collapseTimelineItems(items: OrderTimelineItem[]): OrderTimelineItem[] {
  if (items.length === 0) return []
  const sorted = [...items].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1))
  const out: OrderTimelineItem[] = []
  for (const item of sorted) {
    const prev = out[out.length - 1]
    if (
      prev &&
      collapseKey(prev) === collapseKey(item) &&
      Math.abs(new Date(prev.at).getTime() - new Date(item.at).getTime()) <= COLLAPSE_MS
    ) {
      prev.count = (prev.count ?? 1) + (item.count ?? 1)
      // Keep the newest timestamp (already first).
      continue
    }
    out.push({ ...item, count: item.count ?? 1 })
  }
  return out
}

function near(a: string, b: string, windowMs = DEDUPE_MS): boolean {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) <= windowMs
}

/**
 * Build a raw merged list (before collapse / filter / pagination).
 */
export function buildOrderTimelineItems(input: {
  statusHistory: TimelineRawStatus[]
  confirmationAttempts: TimelineRawAttempt[]
  stockMovements: TimelineRawMovement[]
  shipmentEvents: TimelineRawShipment[]
  activityNotes: TimelineRawActivity[]
  /** Activity rows that are status mirrors (optional; used for sourceUi). */
  activityStatus?: TimelineRawActivity[]
}): OrderTimelineItem[] {
  const items: OrderTimelineItem[] = []
  const statusByToAt = new Map<string, OrderTimelineItem>()

  for (const h of input.statusHistory) {
    const parsed = parseStatusSourceReason(h.reason)
    const fromStatus = h.fromStatus ?? parsed.fromStatus
    const toStatus = h.toStatus
    const who = classifyHistoryActor({
      actorUserId: h.actorUserId,
      actorName: h.actorName,
      reason: h.reason,
      reasonCode: h.reasonCode,
      reasonParams: h.reasonParams,
    })
    const reasonText = historyReasonText(h.reason, h.reasonCode, h.reasonParams)
    // Same-status rows are edits (fee, notes, import undo): keep them when they carry a reason.
    if (fromStatus && fromStatus === toStatus) {
      if (!reasonText && h.reasonCode !== 'shippingFeeChanged' && h.reasonCode !== 'shippingFeeChangedNote') continue
      items.push({
        id: `status:${h.id}`,
        at: h.createdAt,
        filter: 'status',
        kind: 'order_edit',
        icon: 'note',
        actorName: who.kind === 'member' ? who.name : h.actorName,
        actorUserId: h.actorUserId,
        summaryKey: 'orderDrawer.timeline.orderEdit',
        summaryParams: {
          actor: who.name,
          whoKind: who.kind,
          carrier: who.carrier,
          rule: who.rule,
          reason: reasonText ?? h.reason,
        },
        fallback: reasonText ?? h.reason ?? 'Modification',
        fromStatus,
        toStatus,
        sourceUi: parsed.sourceUi,
      })
      continue
    }
    const item: OrderTimelineItem = {
      id: `status:${h.id}`,
      at: h.createdAt,
      filter: SHIPPING_STATUSES.has(toStatus) ? 'shipping' : 'status',
      kind: 'status_change',
      icon: 'status',
      actorName: who.kind === 'member' ? who.name : h.actorName,
      actorUserId: h.actorUserId,
      summaryKey: 'orderDrawer.timeline.statusChanged',
      summaryParams: {
        actor: who.name,
        whoKind: who.kind,
        carrier: who.carrier,
        rule: who.rule,
        reason: reasonText,
        fromStatus,
        toStatus,
      },
      fallback: h.actorName
        ? `${h.actorName} a passé la commande en ${toStatus}`
        : `Statut → ${toStatus}`,
      fromStatus,
      toStatus,
      sourceUi: parsed.sourceUi,
    }
    items.push(item)
    statusByToAt.set(`${toStatus}|${h.createdAt.slice(0, 16)}`, item)
  }

  // Attach sourceUi from activity metadata when reason was free text.
  for (const a of input.activityStatus ?? []) {
    const meta = a.metadata && typeof a.metadata === 'object' ? (a.metadata as Record<string, unknown>) : null
    const toStatus = typeof meta?.toStatus === 'string' ? meta.toStatus : null
    const source = typeof meta?.source === 'string' ? meta.source.toLowerCase() : null
    if (!toStatus || !source) continue
    const sourceUi: TimelineSourceUi =
      source === 'table'
        ? 'list'
        : source === 'drawer'
          ? 'drawer'
          : source === 'bulk'
            ? 'bulk'
            : source === 'queue'
              ? 'queue'
              : 'system'
    for (const item of items) {
      if (
        item.kind === 'status_change' &&
        item.toStatus === toStatus &&
        !item.sourceUi &&
        near(item.at, a.occurredAt)
      ) {
        item.sourceUi = sourceUi
      }
    }
  }

  let attemptOrdinal = input.confirmationAttempts.length
  for (const a of input.confirmationAttempts) {
    const idx = a.attemptIndex ?? attemptOrdinal
    attemptOrdinal -= 1
    const duration = formatCallDuration(a.handleTimeMs)
    items.push({
      id: `call:${a.id}`,
      at: a.createdAt,
      filter: 'call',
      kind: 'call',
      icon: 'phone',
      actorName: a.agentName,
      actorUserId: a.agentUserId,
      summaryKey: 'orderDrawer.timeline.call',
      summaryParams: {
        actor: a.agentName,
        outcome: a.outcome,
        attempt: idx,
        duration,
        callbackAt: a.callbackAt,
      },
      fallback: `${a.agentName} — ${a.outcome}${duration ? `, appel ${duration}` : ''}`,
      toStatus: a.nextStatus,
      noteBody: a.reason,
    })
  }

  // Stock: keep as attachable lines; also emit standalone if no parent within window.
  const stockOrphans: OrderTimelineItem[] = []
  for (const m of input.stockMovements) {
    const line: TimelineStockLine = {
      qty: m.qty,
      label: variantLabel(m.variant),
      warehouse: warehouseLabel(m.warehouse),
    }
    const parent = items.find(
      (it) =>
        (it.kind === 'status_change' || it.kind === 'call') &&
        near(it.at, m.createdAt, 5 * 60_000) &&
        (it.actorUserId == null || m.actorUserId == null || it.actorUserId === m.actorUserId),
    )
    if (parent) {
      parent.stockLines = [...(parent.stockLines ?? []), line]
      continue
    }
    stockOrphans.push({
      id: `stock:${m.id}`,
      at: m.createdAt,
      filter: 'stock',
      kind: 'stock',
      icon: 'box',
      actorName: m.actorName,
      actorUserId: m.actorUserId,
      summaryKey: 'orderDrawer.timeline.stock',
      summaryParams: {
        actor: m.actorName,
        type: m.type,
        qty: m.qty,
        product: line.label,
        warehouse: line.warehouse,
      },
      fallback: `${m.qty > 0 ? '+' : ''}${m.qty} ${line.label}${line.warehouse ? ` · ${line.warehouse}` : ''}`,
      stockLines: [line],
    })
  }
  items.push(...stockOrphans)

  for (const s of input.shipmentEvents) {
    // Dedupe shipment status that mirrors OrderStatusHistory.
    if (s.kind === 'status' && s.status) {
      const dup = items.find(
        (it) =>
          it.kind === 'status_change' &&
          it.toStatus === s.status &&
          near(it.at, s.at),
      )
      if (dup) continue
    }

    let icon: TimelineIcon = 'truck'
    let filter: Exclude<TimelineFilter, 'all'> = 'shipping'
    let summaryKey = 'orderDrawer.timeline.shipment'
    const chips: TimelineChip[] = []
    if (s.kind === 'label_printed') {
      icon = 'printer'
      summaryKey = 'orderDrawer.timeline.labelPrinted'
    } else if (s.kind === 'manifest') {
      icon = 'truck'
      summaryKey = 'orderDrawer.timeline.manifest'
      if (s.code) chips.push({ kind: 'manifest', label: s.code, copyValue: s.code })
    } else if (s.kind === 'synced') {
      icon = 'truck'
      summaryKey = 'orderDrawer.timeline.synced'
      if (s.tracking)
        chips.push({ kind: 'tracking', label: s.tracking, copyValue: s.tracking })
    } else if (s.kind === 'carrier_event' || s.kind === 'carrier_status') {
      icon = 'carrier'
      summaryKey = 'orderDrawer.timeline.carrier'
      const raw = `${s.label} ${s.detail ?? ''}`.toLowerCase()
      const carrier = raw.includes('intigo') ? 'intigo' : raw.includes('shipper') ? 'shipper' : null
      items.push({
        id: `ship:${s.kind}:${s.at}:${s.label}`,
        at: s.at,
        filter,
        kind: s.kind,
        icon,
        actorName: null,
        actorUserId: null,
        summaryKey,
        summaryParams: { label: s.label, detail: s.detail ?? null, count: s.count ?? null },
        fallback: s.detail ? `${s.label} — ${s.detail}` : s.label,
        chips: chips.length ? chips : undefined,
        count: s.count,
        carrier,
      })
      continue
    } else if (s.kind === 'status' && s.status) {
      // Shipping status without a history twin — treat as status change.
      icon = 'status'
      filter = 'shipping'
      summaryKey = 'orderDrawer.timeline.statusChanged'
      items.push({
        id: `ship:status:${s.at}:${s.status}`,
        at: s.at,
        filter,
        kind: 'status_change',
        icon,
        actorName: null,
        actorUserId: null,
        summaryKey,
        summaryParams: { actor: null, fromStatus: null, toStatus: s.status },
        fallback: s.label,
        toStatus: s.status,
      })
      continue
    }

    const passiveFallback =
      s.kind === 'label_printed'
        ? 'Étiquette imprimée'
        : s.kind === 'manifest'
          ? 'Ajoutée au manifeste'
          : s.kind === 'synced'
            ? 'Expédition synchronisée'
            : s.detail
              ? `${s.label} — ${s.detail}`
              : s.label

    items.push({
      id: `ship:${s.kind}:${s.at}:${s.code ?? s.label}`,
      at: s.at,
      filter,
      kind: s.kind,
      icon,
      actorName: null,
      actorUserId: null,
      summaryKey,
      summaryParams: {
        label: s.label,
        detail: s.detail ?? null,
        count: s.count ?? null,
        code: s.code ?? null,
        tracking: s.tracking ?? null,
      },
      fallback: passiveFallback,
      chips: chips.length ? chips : undefined,
      count: s.count,
    })
  }

  for (const n of input.activityNotes) {
    const body =
      (n.summaryParams && typeof n.summaryParams.body === 'string'
        ? n.summaryParams.body
        : null) ||
      n.description ||
      ''
    items.push({
      id: `note:${n.id}`,
      at: n.occurredAt,
      filter: 'note',
      kind: 'note',
      icon: 'note',
      actorName: n.actorName,
      actorUserId: n.actorUserId,
      summaryKey: 'orderDrawer.timeline.note',
      summaryParams: { actor: n.actorName, body },
      fallback: n.actorName ? `${n.actorName} a ajouté une note` : 'Note',
      noteBody: body,
    })
  }

  void statusByToAt
  return collapseTimelineItems(items)
}

export function filterTimelineItems(
  items: OrderTimelineItem[],
  filter: TimelineFilter,
): OrderTimelineItem[] {
  if (filter === 'all') return items
  return items.filter((i) => i.filter === filter)
}

export function countTimelineFilters(items: OrderTimelineItem[]): Record<TimelineFilter, number> {
  const counts: Record<TimelineFilter, number> = {
    all: items.length,
    status: 0,
    call: 0,
    shipping: 0,
    stock: 0,
    note: 0,
  }
  for (const i of items) {
    counts[i.filter] += 1
  }
  return counts
}

export function paginateTimeline(
  items: OrderTimelineItem[],
  opts: { cursor?: string | null; take?: number },
): { items: OrderTimelineItem[]; nextCursor: string | null } {
  const take = Math.min(Math.max(opts.take ?? 30, 1), 100)
  let start = 0
  if (opts.cursor) {
    try {
      const parsed = JSON.parse(Buffer.from(opts.cursor, 'base64url').toString('utf8')) as {
        at: string
        id: string
      }
      const idx = items.findIndex((i) => i.at === parsed.at && i.id === parsed.id)
      start = idx >= 0 ? idx + 1 : 0
    } catch {
      start = 0
    }
  }
  const slice = items.slice(start, start + take)
  const last = slice[slice.length - 1]
  const nextCursor =
    last && start + take < items.length
      ? Buffer.from(JSON.stringify({ at: last.at, id: last.id }), 'utf8').toString('base64url')
      : null
  return { items: slice, nextCursor }
}
