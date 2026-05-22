export type MetaDatePresetId = '7d' | '30d' | 'this_month' | 'last_month' | 'custom'

export type MetaDateRange = { from: string; to: string }

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function metaRangeFromPreset(preset: MetaDatePresetId): MetaDateRange {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (preset === '7d') {
    const from = new Date(today)
    from.setDate(from.getDate() - 6)
    return { from: toIsoDate(from), to: toIsoDate(today) }
  }
  if (preset === '30d') {
    const from = new Date(today)
    from.setDate(from.getDate() - 29)
    return { from: toIsoDate(from), to: toIsoDate(today) }
  }
  if (preset === 'this_month') {
    const from = new Date(today.getFullYear(), today.getMonth(), 1)
    return { from: toIsoDate(from), to: toIsoDate(today) }
  }
  if (preset === 'last_month') {
    const from = new Date(today.getFullYear(), today.getMonth() - 1, 1)
    const to = new Date(today.getFullYear(), today.getMonth(), 0)
    return { from: toIsoDate(from), to: toIsoDate(to) }
  }
  const from = new Date(today)
  from.setDate(from.getDate() - 29)
  return { from: toIsoDate(from), to: toIsoDate(today) }
}
