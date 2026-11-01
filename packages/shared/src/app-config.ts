/** Réponse /v1/app/config — force update + feature flags. */
export type StaffAppConfigDto = {
  minAppVersion: string
  latestAppVersion: string
  forceUpdate: boolean
  features: {
    wmsEnabled: boolean
    lotsEnabled: boolean
    confirmationEnabled: boolean
    pushEnabled: boolean
    offlineQueueEnabled: boolean
  }
  /** TTL access token mobile (secondes). */
  accessTokenTtlSec: number
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((x) => Number.parseInt(x, 10) || 0)
  const pb = b.replace(/^v/i, '').split('.').map((x) => Number.parseInt(x, 10) || 0)
  const n = Math.max(pa.length, pb.length)
  for (let i = 0; i < n; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da !== db) return da < db ? -1 : 1
  }
  return 0
}

export function needsForceUpdate(appVersion: string | undefined, minAppVersion: string): boolean {
  if (!appVersion) return false
  return compareSemver(appVersion, minAppVersion) < 0
}
