import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'

import {
  assertDevDatabaseAllowed,
  assertTestDatabaseName,
  describeDatabaseMode,
  resolveRuntimeDatabaseUrl,
} from './db-url'
import { dbTrafficMeter } from './db-traffic-meter'

/**
 * Nest = process long-lived.
 * Dev : Postgres local (Postgres.app / Docker) — voir assertDevDatabaseAllowed.
 * Prod : DIRECT_URL / DATABASE_URL (souvent Supabase) via .env de déploiement.
 *
 * Query metering uses Prisma log events (`query`) — `$use` middleware was removed in Prisma 5+.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name)

  constructor() {
    const url = resolveRuntimeDatabaseUrl()
    assertDevDatabaseAllowed(url)
    // Sous Jest : même si .env pointe vers Supabase, refus si pas *_test local.
    if (process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test') {
      assertTestDatabaseName(url)
    }
    const meterOn = dbTrafficMeter.enabled()
    super({
      ...(url ? { datasources: { db: { url } } } : {}),
      ...(meterOn
        ? {
            log: [{ emit: 'event', level: 'query' } as const],
          }
        : {}),
    })

    if (meterOn) {
      // Response payload size is not in the event; estimate from SQL text + fixed overhead.
      this.$on('query' as never, (e: Prisma.QueryEvent) => {
        dbTrafficMeter.recordQuery(e.query)
      })
    }
  }

  onModuleInit() {
    const url = resolveRuntimeDatabaseUrl()
    const info = describeDatabaseMode(url)
    this.logger.log(
      `DB host=${info.host} port=${info.port} database=${info.database} mode=${info.mode} pgbouncer=${info.pgbouncer}`,
    )
    if (info.mode !== 'local' && (process.env.NODE_ENV || 'development') !== 'production') {
      this.logger.warn(
        'DB distante en non-production (ALLOW_REMOTE_DB=1). Risque de divergence local/cloud.',
      )
    }
    dbTrafficMeter.start()
  }

  async onModuleDestroy() {
    dbTrafficMeter.stop()
    await this.$disconnect()
  }
}
