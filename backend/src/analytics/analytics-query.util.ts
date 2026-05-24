/** Parse query param as string array (`a,b` or repeated keys). */
export function parseStringArrayQuery(value: unknown): string[] | undefined {
  if (value == null || value === '') return undefined
  if (Array.isArray(value)) {
    const flat = value.flatMap((v) => String(v).split(','))
    const out = flat.map((s) => s.trim()).filter(Boolean)
    return out.length > 0 ? [...new Set(out)] : undefined
  }
  if (typeof value === 'string') {
    const out = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return out.length > 0 ? [...new Set(out)] : undefined
  }
  return undefined
}
