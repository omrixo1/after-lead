/** Durée relative FR courte : « 12 h », « 45 min », « 2 j ». */
export function formatDurationFr(ms: number): string {
  const min = Math.max(1, Math.round(Math.max(0, ms) / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} h`
  return `${Math.floor(h / 24)} j`
}
