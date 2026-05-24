/** Découpe une plage ISO en N sous-périodes égales (sparklines dashboard). */
export function periodBucketsIso(
  fromIso: string,
  toIso: string,
  count: number,
): { from: string; to: string }[] {
  const from = new Date(fromIso)
  const to = new Date(toIso)
  const totalMs = to.getTime() - from.getTime()
  if (totalMs <= 0 || Number.isNaN(totalMs) || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return [{ from: fromIso, to: toIso }]
  }
  const buckets: { from: string; to: string }[] = []
  const step = totalMs / count
  for (let i = 0; i < count; i++) {
    const bStart = new Date(from.getTime() + step * i)
    const bEnd = i === count - 1 ? to : new Date(from.getTime() + step * (i + 1) - 1)
    buckets.push({ from: bStart.toISOString(), to: bEnd.toISOString() })
  }
  return buckets
}
