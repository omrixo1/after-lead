import type { MessageKey } from '@/lib/i18n'
import type { HandoutDetail, HandoutLine, PackTemplate } from '@/lib/wms-handout-api'

import { bagKindLabel } from './handout-utils'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Units covered by a split: units = 1·a + 2·b + 3·c. */
export function plannedUnits(counts: Record<number, number>): number {
  return Object.entries(counts).reduce((s, [size, bags]) => s + Number(size) * (bags || 0), 0)
}

/** Units left loose (negative = the split exceeds the quantity). */
export function looseUnits(qty: number, counts: Record<number, number>): number {
  return qty - plannedUnits(counts)
}

/** Total bag count across all formats (including loose ×1 rows). */
export function bagCount(counts: Record<number, number>): number {
  return Object.values(counts).reduce((s, bags) => s + (bags || 0), 0)
}

/** True when the product has at least one pack format larger than a single unit. */
export function hasPackFormats(formats: number[]): boolean {
  return formats.some((size) => size > 1)
}

/** Non-empty entries of a split, sorted by size, ready for the API. */
export function toPlan(counts: Record<number, number>): Array<{ size: number; bags: number }> {
  return Object.entries(counts)
    .map(([size, bags]) => ({ size: Number(size), bags: Math.trunc(bags || 0) }))
    .filter((p) => p.size > 0 && p.bags > 0)
    .sort((a, b) => a.size - b.size)
}

/** « Unité 3 · ×2 2 · ×3 1 · Reste en vrac 2 » — the packer instruction printed on the slip. */
export function planText(t: T, line: Pick<HandoutLine, 'taken' | 'plan'>): string {
  const plan = line.plan ?? []
  if (!plan.length) return ''
  const parts = plan.map((p) => `${bagKindLabel(t, p.size) ?? ''}: ${p.bags}`)
  const loose = line.taken - plan.reduce((s, p) => s + p.size * p.bags, 0)
  if (loose > 0) parts.push(`${t('wmsHandout.plan.slipLoose')}: ${loose}`)
  return parts.join(' · ')
}

/** « Unité: 3 · Pack ×2: 2 » — the bags the packer really declared (closed handout). Empty when none. */
export function declaredText(t: T, line: Pick<HandoutLine, 'declared'>): string {
  return (line.declared ?? [])
    .filter((d) => d.bags > 0)
    .map((d) => `${bagKindLabel(t, d.size) ?? ''}: ${d.bags}`)
    .join(' · ')
}

/** True when what was declared differs from the morning plan (then the plan is shown as « Prévu »). */
export function declaredDiffersFromPlan(line: Pick<HandoutLine, 'plan' | 'declared'>): boolean {
  const plan = new Map((line.plan ?? []).filter((p) => p.bags > 0).map((p) => [p.size, p.bags]))
  const decl = new Map((line.declared ?? []).filter((d) => d.bags > 0).map((d) => [d.size, d.bags]))
  if (plan.size !== decl.size) return true
  for (const [size, bags] of plan) if (decl.get(size) !== bags) return true
  return false
}

export type DeclareRow = {
  key: string
  variantId: string
  title: string
  size: number
  templateId: string
  code: string
  /** Bags still to prepare (target − declared), never below 0. */
  target: number
  kitLines?: Array<{ variantId: string; qty: number; title: string }>
}

/** One row per (product, format) of the manager's split that still has bags to prepare and a bag model to declare. */
export function declareRows(handout: HandoutDetail, templates: PackTemplate[]): DeclareRow[] {
  const rows: DeclareRow[] = []
  for (const l of handout.lines) {
    for (const p of l.plan ?? []) {
      const target = p.bags - p.done
      if (target <= 0) continue
      const tpl = templates.find(
        (x) => x.active && x.lines.length === 1 && x.lines[0]!.variantId === l.variantId && x.lines[0]!.qty === p.size,
      )
      if (!tpl) continue
      rows.push({
        key: `${l.variantId}:${p.size}`,
        variantId: l.variantId,
        title: l.variant?.title ?? l.variantId,
        size: p.size,
        templateId: tpl.id,
        code: tpl.code,
        target,
      })
    }
  }
  for (const m of handout.packPlanMixed ?? []) {
    const target = m.parcels - (m.done ?? 0)
    if (target <= 0) continue
    rows.push({
      key: `kit:${m.templateId}`,
      variantId: m.lines[0]?.variantId ?? m.templateId,
      title: m.name,
      size: 0,
      templateId: m.templateId,
      code: m.code ?? m.templateId,
      target,
      kitLines: m.lines,
    })
  }
  return rows
}

export type PlannedParcel = {
  key: string
  name: string
  composition: string
  parcels: number
  done: number
}

/** Parcels the packer was asked to build: single-product formats, then kits. */
export function plannedParcels(handout: HandoutDetail): PlannedParcel[] {
  const rows: PlannedParcel[] = []
  for (const l of handout.lines) {
    const title = l.variant?.title ?? l.variantId
    for (const p of l.plan ?? []) {
      if (p.bags <= 0) continue
      rows.push({
        key: `${l.variantId}:${p.size}`,
        name: p.size === 1 ? title : `${title} ×${p.size}`,
        composition: `${p.size} ${title}`,
        parcels: p.bags,
        done: p.done,
      })
    }
  }
  for (const m of handout.packPlanMixed ?? []) {
    if (m.parcels <= 0) continue
    rows.push({
      key: `kit:${m.templateId}`,
      name: m.name,
      composition: m.lines.map((l) => `${l.qty} ${l.title}`).join(' + '),
      parcels: m.parcels,
      done: m.done ?? 0,
    })
  }
  return rows
}
