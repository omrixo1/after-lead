/** Main-thread tasks longer than this are logged (dev only). Target: 0 over 50 ms on Analytique load. */
export const LONG_TASK_WARN_MS = 50

/**
 * Dev-only regression guard: logs every main-thread task over {@link LONG_TASK_WARN_MS} with the route
 * it happened on, so a jank (a timer re-rendering a whole page, an unmemoised table…) shows in the console.
 */
export function installLongTaskGuard(): void {
  if (typeof PerformanceObserver === 'undefined') return
  if (!PerformanceObserver.supportedEntryTypes?.includes('longtask')) return
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration <= LONG_TASK_WARN_MS) continue
      const route = `${window.location.pathname}${window.location.search}`
      console.warn(`[perf] long task ${Math.round(entry.duration)} ms on ${route}`, entry)
    }
  })
  observer.observe({ type: 'longtask', buffered: true })
}
