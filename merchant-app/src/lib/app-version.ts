/**
 * Bump when persisted config data, or the way it is turned into labels, changes:
 * the new value drops every disk-persisted query and re-scopes in-memory keys.
 */
export const CACHE_SCHEMA_VERSION = 2

/**
 * Build/app version used in cache keys + persist buster.
 * `VITE_APP_VERSION` is a unique id per production build (see vite.config.ts),
 * so every deploy wipes stale persisted config.
 */
export function getAppVersion(): string {
  const fromEnv =
    (typeof import.meta !== 'undefined' &&
      (import.meta.env?.VITE_APP_VERSION as string | undefined)?.trim()) ||
    ''
  const build = fromEnv || (typeof import.meta !== 'undefined' && import.meta.env?.MODE) || 'dev'
  return `${build}.c${CACHE_SCHEMA_VERSION}`
}
