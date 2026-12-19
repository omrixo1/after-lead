/**
 * Background jobs (crons, workers, interval timers) — scope.
 *
 *   off        no job runs (default on a dev machine)
 *   allowlist  jobs run ONLY for the tenant slugs in JOBS_TENANT_ALLOWLIST;
 *              every other tenant is skipped (and logged)
 *   all        every tenant (production, or a dev machine on a LOCAL database)
 *
 * Rules (never run jobs for real client tenants from a dev machine):
 *  - DISABLE_BACKGROUND_JOBS=true|1|yes|on keeps every job off, even when
 *    JOBS_TENANT_ALLOWLIST is set.
 *  - JOBS_TENANT_ALLOWLIST is honoured only outside production, and only when
 *    jobs are enabled. In production it is ignored — a stray value must never
 *    silence jobs for every merchant.
 *  - Outside production with ALLOW_REMOTE_DB=1 (dev API → Supabase) "all" is
 *    refused: without an allowlist the scope is "off", even if
 *    DISABLE_BACKGROUND_JOBS=false. With an allowlist, only those slugs run.
 */

export type JobsScope =
  | { mode: 'off' }
  | { mode: 'all' }
  | { mode: 'allowlist'; slugs: string[] }

const TRUTHY = new Set(['1', 'true', 'yes', 'on'])

function envFlag(env: NodeJS.ProcessEnv, name: string): boolean {
  return TRUTHY.has((env[name] ?? '').trim().toLowerCase())
}

/** Production process (never honours the dev allowlist). */
export function isProductionRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.NODE_ENV ?? '').trim().toLowerCase() === 'production'
}

const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/

/** `vea, wms-demo-test` → ['vea','wms-demo-test'] (lowercased, deduped, invalid dropped). */
export function parseJobsTenantAllowlist(raw: string | null | undefined): string[] {
  const out: string[] = []
  for (const part of (raw ?? '').split(/[\s,;]+/)) {
    const slug = part.trim().toLowerCase()
    if (slug && SLUG_RE.test(slug) && !out.includes(slug)) out.push(slug)
  }
  return out
}

/** Raw DISABLE_BACKGROUND_JOBS flag (also gates e-mail / webhook registration). */
export function isBackgroundJobsDisabled(): boolean {
  return envFlag(process.env, 'DISABLE_BACKGROUND_JOBS')
}

export function getJobsScope(env: NodeJS.ProcessEnv = process.env): JobsScope {
  // DISABLE wins over the allowlist: a local .env that keeps both flags must
  // not start crons just because vea/wms-demo-test are listed.
  if (envFlag(env, 'DISABLE_BACKGROUND_JOBS')) return { mode: 'off' }
  const prod = isProductionRuntime(env)
  if (!prod) {
    const slugs = parseJobsTenantAllowlist(env.JOBS_TENANT_ALLOWLIST)
    if (slugs.length) return { mode: 'allowlist', slugs }
  }
  // NODE_ENV=test is always the local *_test database (jest asserts it); Prisma's
  // own .env autoload can re-inject ALLOW_REMOTE_DB there, so it is not a signal.
  const test = (env.NODE_ENV ?? '').trim().toLowerCase() === 'test'
  if (!prod && !test && envFlag(env, 'ALLOW_REMOTE_DB')) return { mode: 'off' }
  return { mode: 'all' }
}

/** Any job may run (all tenants or an allowlist). */
export function backgroundJobsEnabled(): boolean {
  return getJobsScope().mode !== 'off'
}

/** Public shape for /health and boot logs. */
export function describeJobsScope(env: NodeJS.ProcessEnv = process.env): {
  jobsScope: JobsScope['mode']
  jobsAllowlist: string[]
} {
  const scope = getJobsScope(env)
  return {
    jobsScope: scope.mode,
    jobsAllowlist: scope.mode === 'allowlist' ? scope.slugs : [],
  }
}

/** Set but unusable / ignored — surfaced once at boot. */
export function jobsAllowlistWarning(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.JOBS_TENANT_ALLOWLIST ?? '').trim()
  if (!raw) return null
  if (isProductionRuntime(env)) {
    return 'JOBS_TENANT_ALLOWLIST is ignored in production (jobs run for all tenants).'
  }
  if (!parseJobsTenantAllowlist(raw).length) {
    return 'JOBS_TENANT_ALLOWLIST has no valid slug — treated as unset (jobs stay off).'
  }
  if (envFlag(env, 'DISABLE_BACKGROUND_JOBS')) {
    return 'DISABLE_BACKGROUND_JOBS is set — JOBS_TENANT_ALLOWLIST is ignored (jobs stay off). Set DISABLE_BACKGROUND_JOBS=false to run jobs for the allowlisted tenants only.'
  }
  return null
}
