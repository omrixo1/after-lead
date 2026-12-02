/** Pool connections a single request may use at once (runtime pool is 8–10). */
export const REQUEST_DB_CONCURRENCY = 4

/** `Promise.all(items.map(fn))` with at most `limit` calls in flight; results keep input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i]!, i)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker))
  return results
}

/**
 * Like `Promise.all(tasks.map(t => t()))` but at most `limit` tasks run at once.
 * Preserves heterogeneous tuple result types (unlike mapLimit over `(() => Promise<…>)[]`).
 */
export async function allLimit<T extends readonly (() => Promise<unknown>)[]>(
  tasks: T,
  limit: number,
): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const results = await mapLimit(
    Array.from({ length: tasks.length }, (_, i) => i),
    limit,
    (i) => tasks[i]!(),
  )
  return results as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }
}
