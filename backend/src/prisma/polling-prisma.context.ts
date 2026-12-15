import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * Polling / badge / heartbeat paths share the jobs pool (connection_limit=2)
 * so they cannot starve user-facing HTTP queries on the main pool.
 */
export const pollingPrismaAls = new AsyncLocalStorage<boolean>()

export function runWithPollingPrisma<T>(fn: () => Promise<T>): Promise<T> {
  return pollingPrismaAls.run(true, fn)
}

export function isPollingPrismaContext(): boolean {
  return pollingPrismaAls.getStore() === true
}
