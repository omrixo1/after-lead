/**
 * Build/app version used in cache keys + persist buster.
 * Bumps on deploy so stale persisted config is wiped.
 */
export function getAppVersion(): string {
  const fromEnv =
    (typeof import.meta !== 'undefined' &&
      (import.meta.env?.VITE_APP_VERSION as string | undefined)?.trim()) ||
    ''
  if (fromEnv) return fromEnv
  // Vite injects at build time; fallback keeps local/dev stable within a session.
  return (typeof import.meta !== 'undefined' && import.meta.env?.MODE) || 'dev'
}
