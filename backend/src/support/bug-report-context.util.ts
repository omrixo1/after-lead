/** Clés / motifs exclus du contexte technique (tokens, corps, PII client). */
const BLOCKED_KEY =
  /^(authorization|cookie|token|access[_-]?token|refresh[_-]?token|password|secret|api[_-]?key|bearer|ssn|card|cvv|phone|email|customer(name|phone|email)?|full.?name|address|pii|body|payload|requestbody|responsebody)$/i

const BLOCKED_PATH_SEG = /\/(password|token|secret)\b/i

export type SafeApiCall = {
  method: string
  path: string
  status: number | null
  durationMs: number | null
  requestId: string | null
  at: string
}

export type SafeConsoleEntry = {
  level: 'error' | 'warn'
  message: string
  at: string
}

/**
 * Sanitize client-provided technical context: drop bodies, tokens, PII keys;
 * keep only allow-listed API call fields and truncated console messages.
 */
export function sanitizeBugContext(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const src = raw as Record<string, unknown>

  const out: Record<string, unknown> = {}

  const copyScalar = (key: string, max = 500) => {
    const v = src[key]
    if (typeof v === 'string') out[key] = v.slice(0, max)
    else if (typeof v === 'number' || typeof v === 'boolean') out[key] = v
  }

  for (const key of [
    'url',
    'route',
    'pageTitle',
    'appVersion',
    'browser',
    'os',
    'screenWidth',
    'screenHeight',
    'language',
    'theme',
    'userId',
    'userRole',
    'tenantId',
    'timestamp',
    'sourceApp',
  ]) {
    copyScalar(key)
  }

  out.apiCalls = sanitizeApiCalls(src.apiCalls)
  out.consoleEntries = sanitizeConsoleEntries(src.consoleEntries)

  return out
}

export function sanitizeApiCalls(raw: unknown): SafeApiCall[] {
  if (!Array.isArray(raw)) return []
  const out: SafeApiCall[] = []
  for (const item of raw.slice(-20)) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const method = typeof o.method === 'string' ? o.method.toUpperCase().slice(0, 10) : 'GET'
    let path = typeof o.path === 'string' ? o.path.slice(0, 300) : ''
    path = path.split('?')[0] || path
    if (BLOCKED_PATH_SEG.test(path)) continue
    // Never keep query strings that may contain tokens
    out.push({
      method,
      path,
      status: typeof o.status === 'number' ? o.status : null,
      durationMs: typeof o.durationMs === 'number' ? Math.round(o.durationMs) : null,
      requestId: typeof o.requestId === 'string' ? o.requestId.slice(0, 64) : null,
      at: typeof o.at === 'string' ? o.at.slice(0, 40) : new Date().toISOString(),
    })
  }
  return out
}

export function sanitizeConsoleEntries(raw: unknown): SafeConsoleEntry[] {
  if (!Array.isArray(raw)) return []
  const out: SafeConsoleEntry[] = []
  for (const item of raw.slice(-20)) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const level = o.level === 'warn' ? 'warn' : 'error'
    let message = typeof o.message === 'string' ? o.message : String(o.message ?? '')
    message = redactPiiInText(message).slice(0, 500)
    out.push({
      level,
      message,
      at: typeof o.at === 'string' ? o.at.slice(0, 40) : new Date().toISOString(),
    })
  }
  return out
}

/** Deep scrub of arbitrary objects (used in tests / defensive). */
export function scrubObjectDeep(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[max-depth]'
  if (value == null) return value
  if (typeof value === 'string') return redactPiiInText(value).slice(0, 500)
  if (typeof value !== 'object') return value
  if (Array.isArray(value)) return value.slice(0, 30).map((v) => scrubObjectDeep(v, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (BLOCKED_KEY.test(k)) continue
    out[k] = scrubObjectDeep(v, depth + 1)
  }
  return out
}

export function redactPiiInText(text: string): string {
  return text
    .replace(/\b[\w.+-]+@[\w.-]+\.\w{2,}\b/g, '[email]')
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, '[phone]')
    .replace(/\b(Bearer|token|password)\s+[^\s]+/gi, '$1 [redacted]')
}

export const BUG_REPORT_LIMITS = {
  maxDescriptionChars: 8_000,
  maxExtraAttachments: 5,
  maxFileBytes: 8 * 1024 * 1024,
  maxAudioBytes: 6 * 1024 * 1024,
  maxReportsPerHour: 10,
  allowedImageMimes: new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  allowedAudioMimes: new Set(['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav']),
} as const
