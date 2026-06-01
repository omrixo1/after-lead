/** Origines autorisées pour CORS (navigateur sur app.afterlead.io → api.afterlead.io). */
export function resolveCorsOrigins(): string[] {
  const defaults = [
    'http://localhost:3000',
    'http://localhost:3003',
    'http://localhost:3005',
    'https://app.afterlead.io',
  ]

  const fromEnv: string[] = []
  const raw = process.env.CORS_ORIGINS?.trim()
  if (raw) {
    fromEnv.push(...raw.split(',').map((s) => s.trim()).filter(Boolean))
  }
  for (const key of ['FRONTEND_PUBLIC_URL', 'FRONTEND_URL'] as const) {
    const v = process.env[key]?.trim()
    if (v) fromEnv.push(v)
  }

  const seen = new Set<string>()
  for (const o of [...defaults, ...fromEnv]) {
    const normalized = o.replace(/\/$/, '')
    if (normalized) seen.add(normalized)
  }
  return [...seen]
}
