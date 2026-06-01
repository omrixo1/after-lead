import { Injectable, Logger } from '@nestjs/common'

import { CrmService } from '../crm/crm.service'
import { PrismaService } from '../prisma/prisma.service'

import { normalizeShopifyDomain } from './shopify-domain.util'

type ShopifyCustomerPayload = {
  id?: number | string
  email?: string | null
  phone?: string | null
}

@Injectable()
export class ShopifyComplianceService {
  private readonly logger = new Logger(ShopifyComplianceService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crm: CrmService,
  ) {}

  /** GDPR customers/data_request — journaliser (export PII géré hors bande si requis). */
  async processCustomerDataRequest(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const customer = this.parseCustomer(payload.customer)
    const dataRequestId =
      payload.data_request &&
      typeof payload.data_request === 'object' &&
      payload.data_request !== null &&
      'id' in payload.data_request
        ? (payload.data_request as { id?: unknown }).id
        : undefined

    this.logger.log(
      `[GDPR] customers/data_request shop=${ctx.shopDomain} customerId=${String(customer?.id ?? '—')} ` +
        `dataRequestId=${String(dataRequestId ?? '—')} tenant=${ctx.tenantId || '—'}`,
    )
  }

  /** GDPR customers/redact — anonymise les confirmations COD correspondant au téléphone client. */
  async processCustomerRedact(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const shopDomain = normalizeShopifyDomain(ctx.shopDomain)
    const customer = this.parseCustomer(payload.customer)
    const phones = this.collectPhoneVariants(customer?.phone)

    if (phones.size === 0) {
      this.logger.log(
        `[GDPR] customers/redact shop=${shopDomain} customerId=${String(customer?.id ?? '—')} — no phone to match`,
      )
      return
    }

    const codAnonymized = await this.prisma.codOrderConfirmation.updateMany({
      where: {
        shopDomain,
        customerPhone: { in: [...phones] },
      },
      data: {
        customerName: 'REDACTED',
        customerPhone: 'REDACTED',
      },
    })

    this.logger.log(
      `[GDPR] customers/redact shop=${shopDomain} customerId=${String(customer?.id ?? '—')} ` +
        `codAnonymized=${codAnonymized.count}`,
    )
  }

  /** GDPR shop/redact — 48 h après désinstallation ; purge tenant gérée ailleurs si applicable. */
  async processShopRedact(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const shopDomain = normalizeShopifyDomain(
      typeof payload.shop_domain === 'string' ? payload.shop_domain : ctx.shopDomain,
    )

    const integration = await this.prisma.channelIntegration.findFirst({
      where: { type: 'SHOPIFY', shopDomain },
      select: { id: true, tenantId: true },
    })

    if (integration?.tenantId) {
      this.logger.log(
        `[GDPR] shop/redact shop=${shopDomain} shopId=${String(payload.shop_id ?? '—')} ` +
          `tenant=${integration.tenantId} integration=${integration.id} ` +
          `— tenant data purge handled by account deletion flow when applicable`,
      )
      return
    }

    this.logger.log(
      `[GDPR] shop/redact shop=${shopDomain} shopId=${String(payload.shop_id ?? '—')} — no integration found`,
    )
  }

  /** app/uninstalled — désactive la boutique et stoppe la synchro. */
  async processAppUninstalled(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const shopDomain = normalizeShopifyDomain(ctx.shopDomain)
    const shopName =
      typeof payload.name === 'string' ? payload.name : shopDomain

    if (ctx.tenantId) {
      await this.disconnectShop(shopDomain, ctx.tenantId)
    }

    this.logger.log(
      `[SHOPIFY] app/uninstalled shop=${shopDomain} name=${shopName} tenant=${ctx.tenantId || '—'}`,
    )
  }

  private async disconnectShop(shopDomain: string, tenantId: string): Promise<void> {
    await this.prisma.shopifyStore.updateMany({
      where: { shopDomain },
      data: { isActive: false },
    })
    await this.prisma.channelIntegration.updateMany({
      where: {
        tenantId,
        type: 'SHOPIFY',
        shopDomain,
      },
      data: {
        status: 'DISCONNECTED',
        accessToken: null,
        lastSyncAt: null,
      },
    })
  }

  private parseCustomer(raw: unknown): ShopifyCustomerPayload | null {
    if (!raw || typeof raw !== 'object') return null
    const o = raw as Record<string, unknown>
    return {
      id: typeof o.id === 'number' || typeof o.id === 'string' ? o.id : undefined,
      email: typeof o.email === 'string' ? o.email : null,
      phone: typeof o.phone === 'string' ? o.phone : null,
    }
  }

  private collectPhoneVariants(raw?: string | null): Set<string> {
    const out = new Set<string>()
    if (!raw?.trim()) return out
    for (const v of this.crm.phoneMatchVariants(raw)) {
      out.add(v)
    }
    const norm = this.crm.normalizePhone(raw)
    if (norm) out.add(norm)
    return out
  }
}
