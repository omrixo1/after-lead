// i18n-ignore-file — console timing helpers only, never rendered.

/** Log Emballage section fetch timings (`[prep.emballage] list=42ms`). */
export async function timedPrepFetch<T>(label: string, run: () => PromiseLike<T>): Promise<T> {
  const t0 = performance.now()
  try {
    return await run()
  } finally {
    console.info(`[prep.emballage] ${label}=${Math.round(performance.now() - t0)}ms`)
  }
}

/** Log handout finish/retour transaction timing (`[prep.finish] save=312ms` / `close=…`). */
export async function timedFinishSave<T>(run: () => PromiseLike<T>, action: 'save' | 'close' = 'close'): Promise<T> {
  const t0 = performance.now()
  try {
    return await run()
  } finally {
    console.info(`[prep.finish] ${action}=${Math.round(performance.now() - t0)}ms`)
  }
}
