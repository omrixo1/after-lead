import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * When true, PrismaService Proxy routes model / raw queries to the jobs pool
 * (connection_limit=2) so background work cannot starve HTTP requests.
 */
export const jobsPrismaAls = new AsyncLocalStorage<boolean>()

export function runWithJobsPrisma<T>(fn: () => Promise<T>): Promise<T> {
  return jobsPrismaAls.run(true, fn)
}

export function isJobsPrismaContext(): boolean {
  return jobsPrismaAls.getStore() === true
}
