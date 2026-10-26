export type BugApiCall = {
  method: string
  path: string
  status: number | null
  durationMs: number | null
  requestId: string | null
  at: string
}

export type BugConsoleEntry = {
  level: 'error' | 'warn'
  message: string
  at: string
}

const MAX = 20
const apiCalls: BugApiCall[] = []
const consoleEntries: BugConsoleEntry[] = []
let consolePatched = false

function pushRing<T>(ring: T[], item: T) {
  ring.push(item)
  if (ring.length > MAX) ring.splice(0, ring.length - MAX)
}

/** Enregistre un appel API (sans corps ni headers). */
export function recordBugApiCall(entry: Omit<BugApiCall, 'at'> & { at?: string }) {
  const path = (entry.path || '').split('?')[0] || ''
  pushRing(apiCalls, {
    method: (entry.method || 'GET').toUpperCase().slice(0, 10),
    path: path.slice(0, 300),
    status: entry.status,
    durationMs: entry.durationMs,
    requestId: entry.requestId,
    at: entry.at || new Date().toISOString(),
  })
}

export function getBugApiCalls(): BugApiCall[] {
  return apiCalls.slice(-MAX)
}

export function getBugConsoleEntries(): BugConsoleEntry[] {
  return consoleEntries.slice(-MAX)
}

function safeStringifyArg(a: unknown): string {
  if (typeof a === 'string') return a
  if (a instanceof Error) return a.message
  try {
    return JSON.stringify(a)
  } catch {
    return String(a)
  }
}

/** Patch console.error / console.warn une seule fois (messages tronqués, sans PII côté serveur). */
export function ensureBugConsoleRing() {
  if (consolePatched || typeof window === 'undefined') return
  consolePatched = true
  const wrap = (level: 'error' | 'warn', original: (...args: unknown[]) => void) => {
    return (...args: unknown[]) => {
      try {
        const message = args.map(safeStringifyArg).join(' ').slice(0, 500)
        pushRing(consoleEntries, { level, message, at: new Date().toISOString() })
      } catch {
        /* ignore */
      }
      original.apply(console, args)
    }
  }
  console.error = wrap('error', console.error.bind(console)) as typeof console.error
  console.warn = wrap('warn', console.warn.bind(console)) as typeof console.warn
}
