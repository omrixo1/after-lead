import { Injectable, Logger } from '@nestjs/common'
import { Interval } from '@nestjs/schedule'

import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Absence automatique (étape 4) : chaque minute, les membres dont le dernier
 * heartbeat dépasse le délai d’inactivité du tenant sont marqués absents
 * (available=false, absentAuto=true → retour automatique au prochain heartbeat).
 * Désactivé par tenant (TenantPresenceSetting.autoAbsentEnabled).
 */
@Injectable()
export class PresenceCron {
  private readonly logger = new Logger(PresenceCron.name)

  constructor(private readonly prisma: PrismaService) {}

  @Interval(60_000)
  async tick(): Promise<void> {
    await runScheduledJob('presence.autoAbsent', async () => {
      try {
        const marked = await this.markIdleMembersAbsent(new Date(), { jobScope: true })
        if (marked > 0) this.logger.log(`Absence automatique : ${marked} membre(s) marqué(s) absent(s)`)
      } catch (err) {
        this.logger.warn(`Absence automatique en échec : ${err instanceof Error ? err.message : err}`)
      }
    })
  }

  /** Marque absents les membres inactifs au-delà du délai. Retourne le nombre. */
  async markIdleMembersAbsent(now: Date, opts?: { jobScope?: boolean }): Promise<number> {
    const all = await this.prisma.tenantPresenceSetting.findMany({
      where: { autoAbsentEnabled: true },
      select: { tenantId: true, idleMinutes: true },
    })
    // Cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (skips logged).
    const settings = opts?.jobScope
      ? await scopeJobTenants(this.prisma, 'presence.autoAbsent', all, (s) => s.tenantId)
      : all
    let marked = 0
    for (const setting of settings) {
      const cutoff = new Date(now.getTime() - Math.max(1, setting.idleMinutes) * 60_000)
      const res = await this.prisma.membership.updateMany({
        where: {
          tenantId: setting.tenantId,
          disabledAt: null,
          available: true,
          lastSeenAt: { lt: cutoff },
        },
        data: { available: false, absentAuto: true },
      })
      marked += res.count
    }
    return marked
  }
}
