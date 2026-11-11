import {
  LAYOUT_STORAGE_KINDS,
  elementPolygon,
  polygonFullyInside,
  polygonsOverlap,
  type LayoutElementDto,
  type LayoutPoint,
} from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import { layoutElementLabel } from '@/pages/wms/layout/layout-names'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

export type LiveIssueKind = 'outside_room' | 'overlap'

export type LiveIssue = {
  clientKey: string
  kind: LiveIssueKind
  message: string
  withKey?: string
}

const STRUCTURAL = new Set(['WALL', 'DOOR', 'COLUMN', 'NO_GO', 'ZONE'])

function isSolid(el: LayoutElementDto): boolean {
  if (el.kind === 'ZONE') return false
  if (LAYOUT_STORAGE_KINDS.includes(el.kind as (typeof LAYOUT_STORAGE_KINDS)[number])) return true
  return STRUCTURAL.has(el.kind) && el.kind !== 'DOOR'
}

/** Live canvas issues: outside room or overlapping solids. */
export function computeLiveIssues(
  elements: LayoutElementDto[],
  room: LayoutPoint[],
  t: TFn,
): LiveIssue[] {
  const label = (el: LayoutElementDto) => layoutElementLabel(el, t)
  const issues: LiveIssue[] = []
  if (room.length < 3) return issues

  for (const el of elements) {
    if (el.kind === 'ZONE') continue
    const poly = elementPolygon(el)
    if (!polygonFullyInside(poly, room)) {
      issues.push({
        clientKey: el.clientKey,
        kind: 'outside_room',
        message: t('wms.layout.validation.outside', { name: label(el) }),
      })
    }
  }

  const solids = elements.filter(isSolid)
  for (let i = 0; i < solids.length; i++) {
    const a = solids[i]!
    const pa = elementPolygon(a)
    for (let j = i + 1; j < solids.length; j++) {
      const b = solids[j]!
      if (!polygonsOverlap(pa, elementPolygon(b), 0.02)) continue
      issues.push({
        clientKey: a.clientKey,
        kind: 'overlap',
        message: t('wms.layout.validation.overlap', { a: label(a), b: label(b) }),
        withKey: b.clientKey,
      })
      issues.push({
        clientKey: b.clientKey,
        kind: 'overlap',
        message: t('wms.layout.validation.overlap', { a: label(b), b: label(a) }),
        withKey: a.clientKey,
      })
    }
  }

  return issues
}

export function issuesByKey(issues: LiveIssue[]): Map<string, LiveIssue[]> {
  const map = new Map<string, LiveIssue[]>()
  for (const issue of issues) {
    const list = map.get(issue.clientKey) ?? []
    list.push(issue)
    map.set(issue.clientKey, list)
  }
  return map
}

export function summarizeNewIssues(prev: LiveIssue[], next: LiveIssue[]): string | null {
  const prevKeys = new Set(prev.map((i) => `${i.clientKey}:${i.kind}:${i.withKey ?? ''}`))
  const fresh = next.filter((i) => !prevKeys.has(`${i.clientKey}:${i.kind}:${i.withKey ?? ''}`))
  if (!fresh.length) return null
  // Prefer one message; collapse duplicate pair overlaps
  const seen = new Set<string>()
  for (const i of fresh) {
    const pair =
      i.kind === 'overlap' && i.withKey
        ? [i.clientKey, i.withKey].sort().join('|')
        : i.clientKey
    if (seen.has(pair)) continue
    seen.add(pair)
    return i.message
  }
  return null
}
