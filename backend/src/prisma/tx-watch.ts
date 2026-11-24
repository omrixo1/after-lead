/**
 * Slow / leaked transaction guard. A transaction holds a pool slot (and on the
 * session pooler a Postgres backend) for its whole life: one that hangs starves
 * every request. Each `$transaction` is named after the code that opened it.
 */

export const DEFAULT_SLOW_TX_MS = 10_000

const SKIP_FRAME = /node_modules|node:internal|[\\/]prisma[\\/](prisma\.service|tx-watch)\.[tj]s|\(<anonymous>\)/

/** First stack frame outside Prisma / this guard, e.g. `StockService.transfer (inventory/stock.service.ts:1897)`. */
export function transactionNameFromStack(stack: string | undefined): string {
  if (!stack) return 'unknown'
  for (const raw of stack.split('\n').slice(1)) {
    const line = raw.trim()
    if (!line.startsWith('at ') || SKIP_FRAME.test(line)) continue
    const m = /^at (?:async )?(?:(.+?) \()?(.+?):(\d+):\d+\)?$/.exec(line)
    if (!m) continue
    const fn = m[1]?.replace(/^Object\./, '') || '<anonymous>'
    const file = m[2]!.replace(/^.*?[\\/](src|dist)[\\/]/, '')
    return `${fn} (${file}:${m[3]})`
  }
  return 'unknown'
}

export function slowTxThresholdMs(env: string | undefined): number {
  const n = Number(env)
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_SLOW_TX_MS
}

/**
 * Wraps a transaction promise: warns once when it is still open after
 * `thresholdMs` (catches leaks that never settle) and again when it settles late.
 */
export function watchTransaction<T>(
  run: () => Promise<T>,
  opts: { name: string; thresholdMs: number; warn: (msg: string) => void; now?: () => number },
): Promise<T> {
  const now = opts.now ?? Date.now
  const started = now()
  const timer = setTimeout(() => {
    opts.warn(`Transaction still open after ${opts.thresholdMs} ms: ${opts.name}`)
  }, opts.thresholdMs)
  timer.unref?.()
  const settle = () => {
    clearTimeout(timer)
    const ms = now() - started
    if (ms > opts.thresholdMs) opts.warn(`Slow transaction ${ms} ms: ${opts.name}`)
  }
  let p: Promise<T>
  try {
    p = run()
  } catch (e) {
    settle()
    throw e
  }
  return p.then(
    (v) => {
      settle()
      return v
    },
    (e) => {
      settle()
      throw e
    },
  )
}
