/**
 * Quand DISABLE_BACKGROUND_JOBS=true|1|yes : API seule
 * (pas de crons Nest Schedule, workers interval, etc.).
 * Utilisé en local quand DATABASE_URL pointe vers Supabase prod.
 */
export function isBackgroundJobsDisabled(): boolean {
  const v = (process.env.DISABLE_BACKGROUND_JOBS ?? '').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

export function backgroundJobsEnabled(): boolean {
  return !isBackgroundJobsDisabled()
}
