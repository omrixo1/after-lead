import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'

import {
  assertDevApiRejectsLocalDb,
  assertDevDatabaseAllowed,
  assertTestDatabaseName,
  describeDatabaseMode,
  devTransactionOptions,
  extractSupabaseProjectRef,
  resolveRuntimeDatabaseUrl,
  resolveSupabaseActiveTarget,
  shouldWarnProdRuntimeOnSessionPort,
} from './db-url'
import { dbTrafficMeter } from './db-traffic-meter'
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

  constructor() {
    const url = resolveRuntimeDatabaseUrl()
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
    const meterOn =
      (!inJest || dbTrafficMeter.enabled()) &&
      (dbTrafficMeter.enabled() || dbTrafficMeter.perRequestLogEnabled() || perfEnabled())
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
      const meterOn =
        dbTrafficMeter.enabled() || dbTrafficMeter.perRequestLogEnabled() || perfEnabled()
      let client: PrismaClient = new PrismaClient({
        datasources: { db: { url: direct } },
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
      this.sessionClient = client
    }
    return this.sessionClient
  }

  onModuleInit() {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase()
    this.logger.log(
      `DB host=${info.host} port=${info.port} database=${info.database} mode=${info.mode} pgbouncer=${info.pgbouncer}`,
    )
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
      const jobsOff = ['true', '1', 'yes'].includes(
        (process.env.DISABLE_BACKGROUND_JOBS ?? '').trim().toLowerCase(),
      )
      this.logger.warn(
        jobsOff
          ? 'DB distante en non-production (ALLOW_REMOTE_DB=1). Background jobs disabled; no local webhook registration.'
          : 'DB distante en non-production (ALLOW_REMOTE_DB=1). Background jobs ON (DISABLE_BACKGROUND_JOBS=false); external webhooks still guarded.',
      )
    }
    dbTrafficMeter.start()
  }

  async onModuleDestroy() {
    dbTrafficMeter.stop()
    if (this.sessionClient) {
      await this.sessionClient.$disconnect().catch(() => undefined)
      this.sessionClient = null
    }
    await this.$disconnect()
  }
}
