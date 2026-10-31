import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'

import {
  assertDevDatabaseAllowed,
  assertTestDatabaseName,
  describeDatabaseMode,
  resolveRuntimeDatabaseUrl,
} from './db-url'

/**
 * Nest = process long-lived.
 * Dev : Postgres local Docker uniquement (voir assertDevDatabaseAllowed).
 * Prod : DIRECT_URL / DATABASE_URL (souvent Supabase) via .env de déploiement.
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
    super(url ? { datasources: { db: { url } } } : undefined)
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
  }

  async onModuleDestroy() {
    await this.$disconnect()
  }
}
