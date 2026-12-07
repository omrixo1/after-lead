import { Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { getJobsScope } from './background-jobs'
import { isTenantArchived } from './tenant/tenant-archive'

import type { PrismaService } from '../prisma/prisma.service'

/**
 * Tenant scoping for background jobs (see background-jobs.ts).
 *
 * `jobTenantIds(prisma)` → `null` when unrestricted (mode "all"), otherwise the
 * ids of the allowlisted slugs (possibly empty = nothing may run). Jobs either
 * push the ids into their query (`jobTenantIdFilter` / `jobTenantIdSql`) or
 * filter rows they already loaded (`scopeJobTenants`, which logs each skip).
 */

const logger = new Logger('JobsScope')

type TenantReader = Pick<PrismaService, 'tenant'>

const CACHE_MS = 60_000
const LOG_EVERY_MS = 10 * 60_000

let cache: { key: string; at: number; ids: string[] } | null = null
const lastLogged = new Map<string, number>()
const warnedUnknown = new Set<string>()

/** Test helper. */
export function resetJobsScopeState() {
  cache = null
  lastLogged.clear()
  warnedUnknown.clear()
}

function shouldLog(key: string, now = Date.now()): boolean {
  const prev = lastLogged.get(key) ?? 0
  if (now - prev < LOG_EVERY_MS) return false
  lastLogged.set(key, now)
  return true
}

/** Allowlisted tenant ids (cached 60 s). `null` = no restriction. */
export async function jobTenantIds(prisma: TenantReader): Promise<string[] | null> {
  const scope = getJobsScope()
  if (scope.mode !== 'allowlist') return null
  const key = scope.slugs.join(',')
  if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.ids
  const rows = await prisma.tenant.findMany({
    where: { slug: { in: scope.slugs } },
    select: { id: true, slug: true, appearanceDefaults: true },
  })
  const found = new Set(rows.map((r) => r.slug))
  for (const slug of scope.slugs) {
    if (!found.has(slug) && !warnedUnknown.has(slug)) {
      warnedUnknown.add(slug)
      logger.warn(`JOBS_TENANT_ALLOWLIST slug "${slug}" matches no tenant — ignored`)
    }
  }
  const ids = rows.filter((r) => !isTenantArchived(r.appearanceDefaults)).map((r) => r.id)
  cache = { key, at: Date.now(), ids }
  return ids
}

/** Prisma `where` fragment: `{}` when unrestricted. Spread into any model with `tenantId`. */
export function jobTenantIdFilter(ids: string[] | null): { tenantId?: { in: string[] } } {
  return ids === null ? {} : { tenantId: { in: ids } }
}

/** Identifier characters only (`ap."tenantId"`, `"tenantId"`, `i.tenantId`). */
const COLUMN_RE = /^[A-Za-z0-9_."]+$/

/**
 * Raw SQL fragment `AND <column> IN (...)` (empty when unrestricted,
 * `AND FALSE` when the allowlist resolved to nothing). `column` is a constant
 * identifier such as `ap."tenantId"` — never user input.
 */
export function jobTenantIdSql(ids: string[] | null, column: string): Prisma.Sql {
  if (ids === null) return Prisma.empty
  if (!COLUMN_RE.test(column)) throw new Error(`jobTenantIdSql: unsafe column ${column}`)
  if (!ids.length) return Prisma.sql`AND FALSE`
  return Prisma.sql`AND ${Prisma.raw(column)} IN (${Prisma.join(ids)})`
}

/**
 * Same as {@link jobTenantIdSql} for tables that only reference a tenant through
 * an AppConnection (e.g. WebhookReceipt.connectionId).
 */
export function jobTenantConnectionSql(
  ids: string[] | null,
  connectionColumn = '"connectionId"',
): Prisma.Sql {
  if (ids === null) return Prisma.empty
  if (!COLUMN_RE.test(connectionColumn)) {
    throw new Error(`jobTenantConnectionSql: unsafe column ${connectionColumn}`)
  }
  if (!ids.length) return Prisma.sql`AND FALSE`
  return Prisma.sql`AND ${Prisma.raw(connectionColumn)} IN (SELECT id FROM "AppConnection" WHERE "tenantId" IN (${Prisma.join(ids)}))`
}

async function logSkippedTenants(prisma: TenantReader, job: string, tenantIds: string[]) {
  const fresh = tenantIds.filter((id) => shouldLog(`${job}|${id}`))
  if (!fresh.length) return
  let slugById = new Map<string, string>()
  try {
    const rows = await prisma.tenant.findMany({
      where: { id: { in: fresh } },
      select: { id: true, slug: true },
    })
    slugById = new Map(rows.map((r) => [r.id, r.slug]))
  } catch {
    /* log ids only */
  }
  for (const id of fresh) {
    logger.log(`skip job=${job} tenant=${slugById.get(id) ?? id} (not in JOBS_TENANT_ALLOWLIST)`)
  }
}

/** Keep only rows of allowlisted tenants; log every skipped tenant (throttled). */
export async function scopeJobTenants<T>(
  prisma: TenantReader,
  job: string,
  rows: T[],
  tenantIdOf: (row: T) => string,
): Promise<T[]> {
  const ids = await jobTenantIds(prisma)
  if (ids === null) return rows
  const allowed = new Set(ids)
  const kept: T[] = []
  const skipped = new Set<string>()
  for (const row of rows) {
    const id = tenantIdOf(row)
    if (allowed.has(id)) kept.push(row)
    else skipped.add(id)
  }
  if (skipped.size) await logSkippedTenants(prisma, job, [...skipped])
  return kept
}

/**
 * Called by runScheduledJob for every job run in allowlist mode: one throttled
 * line per job saying every other tenant is skipped (bulk/queue jobs cannot
 * name the tenants they skip).
 */
export function noteJobsScope(job: string) {
  const scope = getJobsScope()
  if (scope.mode !== 'allowlist') return
  if (!shouldLog(`scope|${job}`)) return
  logger.log(
    `job=${job} restricted to JOBS_TENANT_ALLOWLIST=[${scope.slugs.join(', ')}] — all other tenants skipped`,
  )
}
