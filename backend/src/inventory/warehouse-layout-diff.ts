import type { GeneratedLocationSpec } from './warehouse-layout.types'

export type LayoutPublishDiff = {
  added: Array<{ code: string; elementClientKey: string }>
  removed: Array<{ locationId: string; code: string }>
  renamed: Array<{ locationId: string; fromCode: string; toCode: string }>
  unchanged: number
}

/**
 * Diff generated draft specs against currently linked published locations.
 * `previousById` = map locationId → code from the last published snapshot locationMaps.
 */
export function diffLayoutLocations(
  generated: GeneratedLocationSpec[],
  previousById: Map<string, string>,
): LayoutPublishDiff {
  const keptIds = new Set<string>()
  const added: LayoutPublishDiff['added'] = []
  const renamed: LayoutPublishDiff['renamed'] = []
  let unchanged = 0

  for (const g of generated) {
    if (g.existingLocationId && previousById.has(g.existingLocationId)) {
      keptIds.add(g.existingLocationId)
      const fromCode = previousById.get(g.existingLocationId)!
      if (fromCode !== g.code) {
        renamed.push({
          locationId: g.existingLocationId,
          fromCode,
          toCode: g.code,
        })
      } else {
        unchanged += 1
      }
    } else {
      added.push({ code: g.code, elementClientKey: g.elementClientKey })
    }
  }

  const removed: LayoutPublishDiff['removed'] = []
  for (const [locationId, code] of previousById) {
    if (!keptIds.has(locationId)) {
      removed.push({ locationId, code })
    }
  }

  return { added, removed, renamed, unchanged }
}

export function locationIdsFromSnapshotLocationMaps(
  elements: Array<{ locationMap?: Record<string, string> | null }>,
): Map<string, string> {
  /** id → code unknown here; callers fill codes from DB. We only collect ids. */
  const ids = new Set<string>()
  for (const el of elements) {
    const map = el.locationMap
    if (!map || typeof map !== 'object') continue
    for (const id of Object.values(map)) {
      if (typeof id === 'string' && id) ids.add(id)
    }
  }
  return new Map([...ids].map((id) => [id, '']))
}
