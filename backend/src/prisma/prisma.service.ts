import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'

import {
  assertDevApiRejectsLocalDb,
  assertDevDatabaseAllowed,
  assertTestDatabaseName,
  describeDatabaseMode,
  devTransactionOptions,
  extractSupabaseProjectRef,
  isPrismaPoolTimeoutError,
  readConnectionLimit,
  readEffectiveRuntimeConnectionLimit,
  resolveRuntimeDatabaseUrl,
  resolveSupabaseActiveTarget,
  shouldWarnProdRuntimeOnSessionPort,
  withPrismaPoolParams,
} from './db-url'
import { dbTrafficMeter } from './db-traffic-meter'
import { buildSchemaDriftReport } from './schema-drift'
import { slowTxThresholdMs, transactionNameFromStack, watchTransaction } from './tx-watch'
import { getJobsScope } from '../common/background-jobs'
import { perfEnabled, perfRecordQuery } from '../common/perf-trace'

type TxClient = Prisma.TransactionClient
type InteractiveTxFn<T> = (tx: TxClient) => Promise<T>

/**
 * Nest = process long-lived.
 * Dev default: Postgres.app local — assertDevDatabaseAllowed.
 * Local Supabase switch: DATABASE_URL transaction pooler (PRISMA_USE_DIRECT_URL=0).
 * Prod deploy: DATABASE_URL / DIRECT_URL from server env.
 *
 * Query metering uses Prisma log events (`query`) — `$use` middleware was removed in Prisma 5+.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name)
  /** Session / direct client for interactive `$transaction` when runtime is PgBouncer txn mode. */
  private sessionClient: PrismaClient | null = null
  /**
   * Tiny dedicated pool for `runScheduledJob` bodies (see jobs-prisma.context).
   * connection_limit=2 so crons cannot exhaust the HTTP runtime pool.
   */
  private jobsClient: PrismaClient | null = null

  constructor() {
    const rawUrl = resolveRuntimeDatabaseUrl()
    const url = rawUrl ? ensurePoolParams(rawUrl, 'runtime') : undefined
    assertDevDatabaseAllowed(url)
    // Sous Jest : même si .env pointe vers Supabase, refus si pas *_test local.
    if (process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test') {
      assertTestDatabaseName(url)
    } else {
      // Long-lived API (dev:api): never attach to Postgres.app / Docker local.
      assertDevApiRejectsLocalDb(url)
    }
    // Jest: skip query metering/$extends unless DB_TRAFFIC_METER=1 — wrapping every
    // operation inside interactive TXs pushed stock e2e past the 30s TX timeout.
    const inJest = process.env.JEST_WORKER_ID != null && process.env.JEST_WORKER_ID !== ''
    // Jest: only meter when DB_TRAFFIC_METER=1 — wrapping every op inside interactive TXs
    // pushed stock e2e past the 30s TX timeout. LOG_REQ_TIMING is ignored under Jest.
    const meterOn = dbTrafficMeter.queryMeterEnabled() || (!inJest && perfEnabled())
    const transactionOptions = devTransactionOptions(process.env.NODE_ENV, process.env.PRISMA_TX_TIMEOUT_MS)
    super({
      ...(url ? { datasources: { db: { url } } } : {}),
      ...(transactionOptions ? { transactionOptions } : {}),
      ...(meterOn
        ? {
            log: [{ emit: 'event', level: 'query' } as const],
          }
        : {}),
    })

    let txTarget: PrismaClient = this
    if (meterOn) {
      // $extends keeps AsyncLocalStorage for per-request counts. Object.assign alone
      // misses prototype $queryRaw(Unsafe) — bind those explicitly from the extended client.
      const extended = this.$extends({
        query: {
          $allOperations: async ({ args, query, model, operation }) => {
            const t0 = Date.now()
            try {
              return await query(args)
            } finally {
              const label = `${model ?? 'raw'}.${operation}`
              dbTrafficMeter.recordQuery(label, Date.now() - t0, label)
              perfRecordQuery(Date.now() - t0, label)
            }
          },
        },
      }) as unknown as PrismaClient & Record<string, unknown>
      txTarget = extended
      Object.assign(this, extended)
      for (const key of [
        '$queryRaw',
        '$queryRawUnsafe',
        '$executeRaw',
        '$executeRawUnsafe',
      ] as const) {
        const fn = extended[key]
        if (typeof fn === 'function') {
          ;(this as unknown as Record<string, unknown>)[key] = fn.bind(extended)
        }
      }
    }
    installTransactionWatch(this, txTarget, this.logger)
  }

  /**
   * Interactive transactions need a sticky connection. PgBouncer transaction mode
   * (`:6543` + pgbouncer=true) drops them → "Transaction not found".
   * When Nest runtime uses the txn pooler (`PRISMA_USE_DIRECT_URL=0`), run interactive
   * txs on `DIRECT_URL` (session pooler :5432). Otherwise use the default client.
   */
  async $interactiveTransaction<T>(
    fn: InteractiveTxFn<T>,
    options?: { maxWait?: number; timeout?: number },
  ): Promise<T> {
    const opts = {
      maxWait: options?.maxWait ?? 15_000,
      timeout: options?.timeout ?? 60_000,
    }
    const client = this.sessionClientForInteractiveTx()
    return client.$transaction(fn, opts)
  }

  private sessionClientForInteractiveTx(): PrismaClient {
    const runtime = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(runtime)
    const direct = process.env.DIRECT_URL?.trim()
    const preferPooledRuntime = process.env.PRISMA_USE_DIRECT_URL === '0'
    const needsSession =
      preferPooledRuntime &&
      Boolean(direct) &&
      (info.mode === 'supabase_transaction' || info.pgbouncer)

    if (!needsSession) return this

    if (!this.sessionClient) {
      this.logger.log(
        'Interactive transactions → DIRECT_URL (session pooler); runtime stays on transaction pooler',
      )
      const meterOn = dbTrafficMeter.queryMeterEnabled() || perfEnabled()
      const sessionUrl = ensurePoolParams(direct!, 'session')
      let client: PrismaClient = new PrismaClient({
        datasources: { db: { url: sessionUrl } },
      })
      if (meterOn) {
        client = client.$extends({
          query: {
            $allOperations: async ({ args, query, model, operation }) => {
              const t0 = Date.now()
              try {
                return await query(args)
              } finally {
                const label = `${model ?? 'raw'}.${operation}`
                dbTrafficMeter.recordQuery(label, Date.now() - t0, label)
                perfRecordQuery(Date.now() - t0, label)
              }
            },
          },
        }) as unknown as PrismaClient
      }
      installTransactionWatch(client, client, this.logger)
      this.sessionClient = client
    }
    return this.sessionClient
  }

  /**
   * Dev only: log a loud error when a Prisma model field has no column in the connected DB
   * (migration committed but not applied). Non-blocking, read-only, never throws.
   */
  private startSchemaDriftCheck(nodeEnv: string) {
    if (nodeEnv === 'production' || nodeEnv === 'test') return
    if (process.env.JEST_WORKER_ID || process.env.SCHEMA_DRIFT_CHECK === '0') return
    void buildSchemaDriftReport(this, Prisma.dmmf.datamodel.models)
      .then((report) => {
        if (report) this.logger.error(report)
        else this.logger.log('Schema check: every Prisma model field has a column in the database')
      })
      .catch((err: unknown) => {
        this.logger.warn(`Schema check skipped: ${err instanceof Error ? err.message : String(err)}`)
      })
  }

  /**
   * Time a cheap `SELECT 1` every 30 s. The wall time is pool wait + DB RTT;
   * spikes above the idle baseline mean the Prisma pool is the bottleneck.
   */
  private startPoolWaitProbe(nodeEnv: string) {
    if (nodeEnv !== 'production') return
    if (process.env.JEST_WORKER_ID) return
    const tick = () => {
      const t0 = Date.now()
      void this.$queryRaw`SELECT 1`
        .then(() => {
          const ms = Date.now() - t0
          const limit = readEffectiveRuntimeConnectionLimit(resolveRuntimeDatabaseUrl())
          if (ms >= 50) {
            this.logger.warn(`pool probe SELECT 1 ${ms}ms connection_limit=${limit ?? '(unset)'}`)
          } else {
            this.logger.log(`pool probe SELECT 1 ${ms}ms connection_limit=${limit ?? '(unset)'}`)
          }
        })
        .catch((err: unknown) => {
          this.logPoolTimeout(err, 'pool-probe')
        })
    }
    tick()
    const timer = setInterval(tick, 30_000)
    timer.unref?.()
  }

  /** Log pool exhaustion with limit + hint (never secrets). */
  logPoolTimeout(err: unknown, context: string) {
    if (!isPrismaPoolTimeoutError(err)) return
    const url = resolveRuntimeDatabaseUrl()
    const limit = readConnectionLimit(url) ?? '(unset)'
    this.logger.error(
      `Prisma pool timeout (${context}): connection_limit=${limit}. ` +
        `Usually too many local API processes (each opens a full client pool). ` +
        `Keep one npm run dev:api; check: pgrep -fl 'backend/dist/main|dev-api.cjs'`,
    )
  }

  onModuleInit() {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase()
    const limit = readEffectiveRuntimeConnectionLimit(url)
    this.logger.log(
      `DB host=${info.host} port=${info.port} database=${info.database} mode=${info.mode} pgbouncer=${info.pgbouncer} connection_limit=${limit ?? '(default)'}`,
    )
    this.startPoolWaitProbe(nodeEnv)
    if (info.mode !== 'local') {
      const ref = extractSupabaseProjectRef(url)
      const target = resolveSupabaseActiveTarget()
      this.logger.log(
        `Supabase project=${ref ?? '(unknown)'} target=${target} (prod = live merchants; dev = separate project)`,
      )
    }
    if (shouldWarnProdRuntimeOnSessionPort(nodeEnv, url)) {
      this.logger.warn(
        'Production runtime DB URL uses port 5432 (session pooler / direct). ' +
          'Prefer DATABASE_URL on transaction pooler :6543 with pgbouncer=true&connection_limit=10 ' +
          'and PRISMA_USE_DIRECT_URL=0; keep DIRECT_URL (:5432) for migrate/backup only. ' +
          'Session pooler max clients causes EMAXCONNSESSION during migrate deploy.',
      )
    }
    if (info.mode !== 'local' && nodeEnv !== 'production') {
      const jobs = getJobsScope()
      this.logger.warn(
        jobs.mode === 'allowlist'
          ? `DB distante en non-production (ALLOW_REMOTE_DB=1). Background jobs ONLY for tenants [${jobs.slugs.join(', ')}] (JOBS_TENANT_ALLOWLIST); all other tenants skipped; external webhooks still guarded.`
          : jobs.mode === 'all'
            ? 'DB distante en non-production (ALLOW_REMOTE_DB=1). Background jobs ON for all tenants; external webhooks still guarded.'
            : 'DB distante en non-production (ALLOW_REMOTE_DB=1). Background jobs disabled; no local webhook registration.',
      )
    }
    this.startSchemaDriftCheck(nodeEnv)
    dbTrafficMeter.start()
  }

  /**
   * Background-job Prisma client (limit 2). Created lazily; HTTP keeps the main pool.
   * Prefer `runWithJobsPrisma` + the PrismaModule proxy over calling this directly.
   */
  ensureJobsClient(): PrismaClient {
    if (this.jobsClient) return this.jobsClient
    const rawUrl = resolveRuntimeDatabaseUrl()
    if (!rawUrl) return this
    const info = describeDatabaseMode(rawUrl)
    if (info.mode === 'local') return this
    const jobsUrl = ensurePoolParams(rawUrl, 'jobs')
    this.logger.log(
      `Background jobs → dedicated Prisma pool (connection_limit=${readConnectionLimit(jobsUrl) ?? 2})`,
    )
    const meterOn = dbTrafficMeter.queryMeterEnabled() || perfEnabled()
    let client: PrismaClient = new PrismaClient({
      datasources: { db: { url: jobsUrl } },
    })
    if (meterOn) {
      client = client.$extends({
        query: {
          $allOperations: async ({ args, query, model, operation }) => {
            const t0 = Date.now()
            try {
              return await query(args)
            } finally {
              const label = `${model ?? 'raw'}.${operation}`
              dbTrafficMeter.recordQuery(label, Date.now() - t0, label)
              perfRecordQuery(Date.now() - t0, label)
            }
          },
        },
      }) as unknown as PrismaClient
    }
    installTransactionWatch(client, client, this.logger)
    this.jobsClient = client
    return client
  }

  async onModuleDestroy() {
    dbTrafficMeter.stop()
    if (this.sessionClient) {
      await this.sessionClient.$disconnect().catch(() => undefined)
      this.sessionClient = null
    }
    if (this.jobsClient) {
      await this.jobsClient.$disconnect().catch(() => undefined)
      this.jobsClient = null
    }
    await this.$disconnect()
  }
}

/**
 * Every `$transaction` (batch or interactive) on `client` is named after its caller
 * and logged when it stays open longer than PRISMA_SLOW_TX_MS (default 10 s).
 */
function installTransactionWatch(client: PrismaClient, target: PrismaClient, logger: Logger) {
  const original = target.$transaction.bind(target) as (...args: unknown[]) => Promise<unknown>
  const thresholdMs = slowTxThresholdMs(process.env.PRISMA_SLOW_TX_MS)
  ;(client as unknown as Record<string, unknown>).$transaction = (...args: unknown[]) =>
    watchTransaction(() => original(...args), {
      name: transactionNameFromStack(new Error().stack),
      thresholdMs,
      warn: (msg) => logger.warn(msg),
    })
}

/**
 * Cap Prisma's client-side pool. Without connection_limit, Prisma defaults to
 * num_cpus*2+1 per process — lethal when several orphan Nest processes share Supabase.
 */
function ensurePoolParams(url: string, kind: 'runtime' | 'session' | 'jobs'): string {
  const info = describeDatabaseMode(url)
  if (info.mode === 'local') return url
  const prodRuntime = (process.env.NODE_ENV || '').toLowerCase() === 'production'
  const defaultLimit =
    kind === 'session'
      ? Math.max(1, Number(process.env.DEV_API_SESSION_CONNECTION_LIMIT || 3))
      : kind === 'jobs'
        ? Math.max(1, Number(process.env.DEV_API_JOBS_CONNECTION_LIMIT || 2))
        : Math.max(1, Number(process.env.DEV_API_CONNECTION_LIMIT || (prodRuntime ? 20 : 10)))
  const existing = kind === 'jobs' ? null : readConnectionLimit(url)
  // Transaction pooler (:6543): HTTP runtime floor 10 locally, 20 in production
  // (10 agents × concurrent GETs saturate a 10-slot Prisma pool). Cap stays 30.
  const runtimeFloor = prodRuntime ? 20 : 10
  const limit =
    kind === 'jobs'
      ? defaultLimit
      : kind === 'runtime' && (info.mode === 'supabase_transaction' || info.pgbouncer)
        ? Math.max(existing ?? defaultLimit, runtimeFloor)
        : (existing ?? defaultLimit)
  const timeout = Math.max(1, Number(process.env.DEV_API_POOL_TIMEOUT || 20))
  return withPrismaPoolParams(url, {
    connectionLimit: limit,
    poolTimeoutSec: timeout,
    socketTimeoutSec: Math.max(5, Number(process.env.PRISMA_SOCKET_TIMEOUT_SEC || 60)),
    connectTimeoutSec: Number(process.env.PRISMA_CONNECT_TIMEOUT_SEC) || undefined,
    pgbouncer: info.mode === 'supabase_transaction' || info.pgbouncer,
    applicationName:
      kind === 'session' ? 'afterlead-api-session' : kind === 'jobs' ? 'afterlead-api-jobs' : 'afterlead-api',
  })
}
