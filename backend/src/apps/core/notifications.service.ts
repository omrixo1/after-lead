import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MembershipRole, PlatformRole, Prisma } from '@prisma/client'

import { isBackgroundJobsDisabled } from '../../common/background-jobs'
import { PrismaService } from '../../prisma/prisma.service'

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async notifyPlatformAdmins(input: {
    type: string
    title: string
    body: string
    href?: string
    meta?: Record<string, unknown>
    emailSubject?: string
  }) {
    const admins = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        platformRole: { in: [PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN] },
      },
      select: { id: true, email: true, fullName: true },
    })
    if (!admins.length) return { created: 0 }

    await this.prisma.inAppNotification.createMany({
      data: admins.map((u) => ({
        userId: u.id,
        audience: 'admin',
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        ...(input.meta ? { meta: input.meta as Prisma.InputJsonValue } : {}),
      })),
    })

    if (input.emailSubject) {
      for (const admin of admins) {
        if (admin.email) await this.trySendEmail(admin.email, input.emailSubject, input.body)
      }
    }
    return { created: admins.length }
  }

  /** Évite le spam Monitoring / auth (même type + titre dans la fenêtre). */
  async notifyPlatformAdminsDeduped(
    input: {
      type: string
      title: string
      body: string
      href?: string
      meta?: Record<string, unknown>
      emailSubject?: string
    },
    withinMs = 6 * 60 * 60_000,
  ) {
    const recent = await this.prisma.inAppNotification.findFirst({
      where: {
        audience: 'admin',
        type: input.type,
        title: input.title,
        createdAt: { gte: new Date(Date.now() - withinMs) },
      },
      select: { id: true },
    })
    if (recent) return { created: 0, skipped: true as const }
    const res = await this.notifyPlatformAdmins(input)
    return { ...res, skipped: false as const }
  }

  async notifyTenantManagers(
    tenantId: string,
    input: {
      type: string
      title: string
      body: string
      href?: string
      meta?: Record<string, unknown>
      emailSubject?: string
    },
  ) {
    const members = await this.prisma.membership.findMany({
      where: {
        tenantId,
        disabledAt: null,
        role: { in: [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] },
        user: { status: 'ACTIVE' },
      },
      select: { user: { select: { id: true, email: true } } },
    })
    if (!members.length) return { created: 0 }

    await this.prisma.inAppNotification.createMany({
      data: members.map((m) => ({
        userId: m.user.id,
        audience: 'app',
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        ...(input.meta ? { meta: input.meta as Prisma.InputJsonValue } : {}),
      })),
    })

    if (input.emailSubject) {
      for (const m of members) {
        if (m.user.email) await this.trySendEmail(m.user.email, input.emailSubject, input.body)
      }
    }
    return { created: members.length }
  }

  /** Notification in-app (+ e-mail optionnel) à un utilisateur précis. */
  async notifyUser(
    userId: string,
    audience: 'admin' | 'app',
    input: {
      type: string
      title: string
      body: string
      href?: string
      meta?: Record<string, unknown>
      emailSubject?: string
    },
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE' },
      select: { id: true, email: true },
    })
    if (!user) return { created: 0 }

    await this.prisma.inAppNotification.create({
      data: {
        userId: user.id,
        audience,
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        ...(input.meta ? { meta: input.meta as Prisma.InputJsonValue } : {}),
      },
    })

    if (input.emailSubject && user.email) {
      await this.trySendEmail(user.email, input.emailSubject, input.body)
    }
    return { created: 1 }
  }

  listForUser(userId: string, audience: 'admin' | 'app', take = 30) {
    return this.prisma.inAppNotification.findMany({
      where: { userId, audience },
      orderBy: { createdAt: 'desc' },
      take,
    })
  }

  unreadCount(userId: string, audience: 'admin' | 'app') {
    return this.prisma.inAppNotification.count({
      where: { userId, audience, readAt: null },
    })
  }

  async markRead(userId: string, id: string) {
    const row = await this.prisma.inAppNotification.findFirst({ where: { id, userId } })
    if (!row) return null
    if (row.readAt) return row
    return this.prisma.inAppNotification.update({
      where: { id },
      data: { readAt: new Date() },
    })
  }

  private async trySendEmail(to: string, subject: string, text: string) {
    if (isBackgroundJobsDisabled()) {
      this.logger.debug(`Email skip (background jobs disabled): ${to} — ${subject}`)
      return false
    }
    const host = this.config.get<string>('SMTP_HOST')?.trim()
    if (!host) return false
    try {
      const loadModule = new Function('name', 'return import(name)') as (name: string) => Promise<{
        createTransport: (options: Record<string, unknown>) => {
          sendMail: (message: Record<string, string>) => Promise<unknown>
        }
      }>
      const nodemailer = await loadModule('nodemailer')
      const port = Number(this.config.get<string>('SMTP_PORT') ?? 587)
      const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user: this.config.get<string>('SMTP_USER') ?? '',
          pass: this.config.get<string>('SMTP_PASSWORD') ?? '',
        },
      })
      await transport.sendMail({
        from: this.config.get<string>('SMTP_FROM')?.trim() || 'After Lead <no-reply@afterlead.io>',
        to,
        subject,
        text,
      })
      return true
    } catch (err) {
      this.logger.warn(`Email notification failed: ${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }
}
