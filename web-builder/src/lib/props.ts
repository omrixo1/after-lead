export function str(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

export function num(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function bool(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

export function list(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value.filter((item) => item && typeof item === 'object') as Record<string, unknown>[]
}
