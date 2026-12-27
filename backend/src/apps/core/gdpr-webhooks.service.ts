import { Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { phoneNormalizedOf } from '../../orders/phone-normalized'
import { PrismaService } from '../../prisma/prisma.service'
import { NotificationsService } from './notifications.service'

const REDACTED_NAME = 'Redacted'
const REDACTED_PHONE = ''

@Injectable()
export class GdprWebhooksService {
  private readonly logger = new Logger(GdprWebhooksService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async handleCustomersDataRequest(connectionId: string, payload: unknown) {
    const body = (payload ?? {}) as {
      shop_domain?: string
      customer?: { id?: number | string; email?: string; phone?: string }
      orders_requested?: Array<number | string>
    }
    this.logger.log(
      `GDPR customers/data_request connection=${connectionId} shop=${body.shop_domain} customer=${body.customer?.id}`,
    )
    await this.notifications.notifyPlatformAdmins({
      type: 'gdpr.customers_data_request',
      title: 'Shopify GDPR — data request',
      body: `Demande d’export données client pour ${body.shop_domain ?? connectionId} (customer ${body.customer?.id ?? '?'}). Export manuel requis.`,
      href: '/monitoring',
      meta: {
        connectionId,
        shop: body.shop_domain,
        customerId: body.customer?.id,
        ordersRequested: body.orders_requested,
      },
      emailSubject: '[After Lead] GDPR customers/data_request',
    })
    return { ok: true }
  }

  async handleCustomersRedact(connectionId: string, payload: unknown) {
    const body = (payload ?? {}) as {
      shop_domain?: string
      customer?: { id?: number | string; email?: string; phone?: string }
      orders_to_redact?: Array<number | string>
    }
    const orderIds = (body.orders_to_redact ?? []).map(String).filter(Boolean)
    const email = body.customer?.email?.trim().toLowerCase()
    const phoneDigits = body.customer?.phone?.replace(/\D/g, '')

    const or: Prisma.OrderWhereInput[] = []
    if (orderIds.length) or.push({ externalId: { in: orderIds } })
    if (email) or.push({ customerEmail: { equals: email, mode: 'insensitive' } })
    if (phoneDigits) or.push({ customerPhone: { contains: phoneDigits } })

    if (!or.length) {
      this.logger.warn(`GDPR customers/redact: aucun critère connection=${connectionId}`)
      return { ok: true, updated: 0 }
    }

    const updated = await this.prisma.order.updateMany({
      where: { connectionId, OR: or },
      data: {
        customerName: REDACTED_NAME,
        customerPhone: REDACTED_PHONE,
        phoneNormalized: phoneNormalizedOf(REDACTED_PHONE),
        customerEmail: null,
        shippingCity: '',
        shippingAddress: '',
        shippingGov: null,
        shippingNotes: null,
        raw: Prisma.DbNull,
      },
    })

    // Purge receipt payloads mentioning order ids or customer email (best-effort text match).
    const needles = [...orderIds, email].filter(Boolean) as string[]
    if (needles.length) {
      const receipts = await this.prisma.webhookReceipt.findMany({
        where: { connectionId, payload: { not: Prisma.DbNull } },
        select: { id: true, payload: true },
        take: 5000,
      })
      const toPurge = receipts
        .filter((r) => {
          const text = JSON.stringify(r.payload ?? '').toLowerCase()
          return needles.some((n) => text.includes(String(n).toLowerCase()))
        })
        .map((r) => r.id)
      if (toPurge.length) {
        await this.prisma.webhookReceipt.updateMany({
          where: { id: { in: toPurge } },
          data: { payload: Prisma.DbNull },
        })
      }
    }

    this.logger.log(`GDPR customers/redact connection=${connectionId} orders=${updated.count}`)
    return { ok: true, updated: updated.count }
  }

  async handleShopRedact(connectionId: string) {
    const orders = await this.prisma.order.updateMany({
      where: { connectionId },
      data: {
        customerName: REDACTED_NAME,
        customerPhone: REDACTED_PHONE,
        phoneNormalized: phoneNormalizedOf(REDACTED_PHONE),
        customerEmail: null,
        shippingCity: '',
        shippingAddress: '',
        shippingGov: null,
        shippingNotes: null,
        raw: Prisma.DbNull,
        lines: [],
      },
    })
    await this.prisma.webhookReceipt.updateMany({
      where: { connectionId },
      data: { payload: Prisma.DbNull },
    })
    this.logger.log(`GDPR shop/redact connection=${connectionId} orders=${orders.count}`)
    return { ok: true, orders: orders.count }
  }
}
