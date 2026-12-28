import { displayProductTitle } from '@/lib/variant-display'
import type { PackTemplate, PrepackWaiting } from '@/lib/wms-handout-api'

export type ParcelModel = {
  templateId: string
  kind: 'single' | 'kit'
  name: string
  composition: string
  packQty: number | null
  lines: Array<{ variantId: string; qty: number; title: string }>
}

export type HandoverPart = { units: number }

export type HandoverRow = {
  variantId: string
  title: string
  parts: number[]
  forParcels: number
  extra: number
  total: number
  available: number
  missing: number
}

function lineTitle(line: PackTemplate['lines'][number]): string {
  return displayProductTitle(line.variant?.productTitle, line.variant?.variantTitle ?? line.variant?.title, line.variantId)
}

/** Every active bag model: single-product formats, then kits. */
export function parcelModels(templates: PackTemplate[]): ParcelModel[] {
  const rows = templates
    .filter((t) => t.active && t.lines.length > 0)
    .map((t) => {
      const kind: ParcelModel['kind'] = t.lines.length > 1 ? 'kit' : 'single'
      const lines = t.lines.map((l) => ({ variantId: l.variantId, qty: l.qty, title: lineTitle(l) }))
      return {
        templateId: t.id,
        kind,
        name: t.name || t.code,
        composition: lines.map((l) => `${l.qty} ${l.title}`).join(' + '),
        packQty: kind === 'single' ? (t.packQty ?? t.lines[0]!.qty) : null,
        lines,
      }
    })
  const singles = rows
    .filter((r) => r.kind === 'single')
    .sort((a, b) => a.name.localeCompare(b.name) || (a.packQty ?? 1) - (b.packQty ?? 1))
  const kits = rows.filter((r) => r.kind === 'kit').sort((a, b) => a.name.localeCompare(b.name))
  return [...singles, ...kits]
}

export function waitingByTemplate(waiting: PrepackWaiting | undefined): Map<string, { orders: number; bags: number }> {
  const map = new Map<string, { orders: number; bags: number }>()
  for (const f of waiting?.formats ?? []) {
    if (!f.templateId || f.bags <= 0) continue
    const cur = map.get(f.templateId) ?? { orders: 0, bags: 0 }
    cur.orders += f.orders
    cur.bags += f.bags
    map.set(f.templateId, cur)
  }
  return map
}

export function fillFromWaiting(
  models: ParcelModel[],
  waiting: Map<string, { orders: number; bags: number }>,
): Record<string, number> {
  const qty: Record<string, number> = {}
  for (const m of models) qty[m.templateId] = waiting.get(m.templateId)?.bags ?? 0
  return qty
}

/** Products to hand out = Σ(model qty × units of that product) + optional loose extra. */
export function computeHandover(
  models: ParcelModel[],
  qty: Record<string, number>,
  extra: Record<string, number>,
  available: Record<string, number>,
): HandoverRow[] {
  const byVariant = new Map<string, { title: string; parts: number[] }>()
  for (const m of models) {
    const n = Math.max(0, Math.trunc(qty[m.templateId] ?? 0))
    if (n <= 0) continue
    for (const line of m.lines) {
      const cur = byVariant.get(line.variantId) ?? { title: line.title, parts: [] }
      cur.parts.push(line.qty * n)
      byVariant.set(line.variantId, cur)
    }
  }
  for (const [variantId, n] of Object.entries(extra)) {
    if (n <= 0 || byVariant.has(variantId)) continue
    const model = models.find((m) => m.lines.some((l) => l.variantId === variantId))
    const title = model?.lines.find((l) => l.variantId === variantId)?.title ?? variantId
    byVariant.set(variantId, { title, parts: [] })
  }
  return [...byVariant.entries()]
    .map(([variantId, info]) => {
      const forParcels = info.parts.reduce((s, n) => s + n, 0)
      const loose = Math.max(0, Math.trunc(extra[variantId] ?? 0))
      const total = forParcels + loose
      const have = Math.max(0, available[variantId] ?? 0)
      return {
        variantId,
        title: info.title,
        parts: info.parts,
        forParcels,
        extra: loose,
        total,
        available: have,
        missing: Math.max(0, total - have),
      }
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => a.title.localeCompare(b.title))
}

export function parcelCount(qty: Record<string, number>): number {
  return Object.values(qty).reduce((s, n) => s + Math.max(0, Math.trunc(n || 0)), 0)
}

export function sumExpr(parts: number[]): string {
  if (!parts.length) return '0'
  if (parts.length === 1) return String(parts[0])
  return `${parts.join(' + ')} = ${parts.reduce((s, n) => s + n, 0)}`
}

/** Lines + kit plan saved on the handout. Single-product bags go on packPlan; kits on packPlanMixed. */
export function handoutPayload(
  models: ParcelModel[],
  qty: Record<string, number>,
  handover: HandoverRow[],
  fromLocation: Record<string, string | null>,
): {
  lines: Array<{
    variantId: string
    qty: number
    fromLocationId: string | null
    packPlan: Array<{ size: number; bags: number }>
  }>
  packPlanMixed: Array<{ templateId: string; parcels: number }>
} {
  const packPlanMixed = models
    .filter((m) => m.kind === 'kit' && (qty[m.templateId] ?? 0) > 0)
    .map((m) => ({ templateId: m.templateId, parcels: Math.trunc(qty[m.templateId] ?? 0) }))
  const lines = handover.map((row) => {
    const counts = new Map<number, number>()
    for (const m of models) {
      if (m.kind !== 'single') continue
      const bags = Math.trunc(qty[m.templateId] ?? 0)
      if (bags <= 0) continue
      const line = m.lines[0]
      if (!line || line.variantId !== row.variantId) continue
      const size = m.packQty ?? line.qty
      counts.set(size, (counts.get(size) ?? 0) + bags)
    }
    return {
      variantId: row.variantId,
      qty: row.total,
      fromLocationId: fromLocation[row.variantId] ?? null,
      packPlan: [...counts.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([size, bags]) => ({ size, bags })),
    }
  })
  return { lines, packPlanMixed }
}
