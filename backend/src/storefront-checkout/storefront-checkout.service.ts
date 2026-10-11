import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Prisma, StorefrontProduct } from '@prisma/client'

import { AuditService } from '../audit/audit.service'
import { CrmService } from '../crm/crm.service'
import { InventoryService } from '../inventory/inventory.service'
import { PrismaService } from '../prisma/prisma.service'
import type { StorefrontPublicContext } from '../storefront-public/storefront-public.context'
import { StorefrontPublicException } from '../storefront-public/storefront-public.exception'
import { ShopifyService } from '../shopify/shopify.service'
import {
  websiteStorefrontShopDomain,
  WebsiteChannelService,
} from '../websites/website-channel.service'

import type { CartLineDto } from './dto/cart-line.dto'
import type { PublicCheckoutDto } from './dto/public-checkout.dto'
import { isValidTunisianPhone } from './tunisian-phone.util'
import { verifyTurnstileIfConfigured } from './turnstile-verify.util'

const CHECKOUT_WEBSITE_RATE_LIMIT = 15
const CHECKOUT_WEBSITE_RATE_WINDOW_MS = 60_000

export type ValidatedCartLineDto = {
  storefrontProductId: string
  title: string
  qty: number
  salePrice: number
  lineTotal: number
  currency: string
  inStock: boolean
  stockQty: number
  availableQty: number
}

export type ValidateCartResultDto = {
  items: ValidatedCartLineDto[]
  currency: string
  subtotal: number
  total: number
}

export type CheckoutConfirmationDto = {
  orderReference: string
  message: string
  currency: string
  total: number
}

type ResolvedLine = {
  product: StorefrontProduct
  qty: number
  salePrice: number
  lineTotal: number
  stockQty: number
  inStock: boolean
}

@Injectable()
export class StorefrontCheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly shopify: ShopifyService,
    private readonly websiteChannel: WebsiteChannelService,
    private readonly crm: CrmService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private badRequest(message: string): never {
    throw new StorefrontPublicException('STOREFRONT_BAD_REQUEST', message)
  }

  private rateLimited(): never {
    throw new StorefrontPublicException('STOREFRONT_RATE_LIMITED')
  }

  private roundMoney(value: number): number {
    return Math.round(value * 1000) / 1000
  }

  private splitCustomerName(name: string): {
    customerFirstName?: string
    customerLastName?: string
  } {
    const parts = name.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return {}
    if (parts.length === 1) return { customerFirstName: parts[0] }
    return {
      customerFirstName: parts[0],
      customerLastName: parts.slice(1).join(' '),
    }
  }

  private aggregateRequestedQty(items: CartLineDto[]): Map<string, number> {
    const byProduct = new Map<string, number>()
    for (const line of items) {
      const id = line.storefrontProductId.trim()
      byProduct.set(id, (byProduct.get(id) ?? 0) + line.qty)
    }
    return byProduct
  }

  private async resolveCartLines(
    tenantId: string,
    items: CartLineDto[],
    options?: { enforceStock?: boolean },
  ): Promise<{ lines: ResolvedLine[]; subtotal: number }> {
    const requested = this.aggregateRequestedQty(items)
    const productIds = [...requested.keys()]
    if (productIds.length === 0) this.badRequest('Panier vide.')

    const products = await this.prisma.storefrontProduct.findMany({
      where: {
        id: { in: productIds },
        tenantId,
        status: 'PUBLISHED',
      },
    })

    if (products.length !== productIds.length) {
      this.badRequest('Un ou plusieurs articles ne sont pas disponibles.')
    }

    const productById = new Map(products.map((p) => [p.id, p]))

    const lines: ResolvedLine[] = []
    let subtotal = 0
    const stockCheckLines: Array<{ inventoryItemId: string; quantity: number }> = []

    for (const [productId, qty] of requested) {
      const product = productById.get(productId)
      if (!product) this.badRequest('Un ou plusieurs articles ne sont pas disponibles.')

      const salePrice = Number(product.salePrice)
      const lineTotal = this.roundMoney(salePrice * qty)
      subtotal = this.roundMoney(subtotal + lineTotal)

      stockCheckLines.push({ inventoryItemId: product.inventoryItemId, quantity: qty })

      lines.push({
        product,
        qty,
        salePrice,
        lineTotal,
        stockQty: 0,
        inStock: false,
      })
    }

    const resolvable = await this.inventory.checkResolvableStockForLines(
      tenantId,
      stockCheckLines,
    )

    for (let i = 0; i < lines.length; i++) {
      const result = resolvable.lines[i]
      const available = result?.available ?? 0
      lines[i]!.stockQty = available
      lines[i]!.inStock = result?.sufficient ?? false
    }

    if (options?.enforceStock) {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!
        const result = resolvable.lines[i]
        if (!result?.sufficient) {
          this.badRequest(
            `Stock insuffisant pour « ${line.product.title} » (disponible : ${result?.available ?? 0}, demandé : ${line.qty}). Le stock sera confirmé à la validation de votre commande.`,
          )
        }
      }
    }

    return { lines, subtotal }
  }

  async validateCart(
    ctx: StorefrontPublicContext,
    items: CartLineDto[],
  ): Promise<ValidateCartResultDto> {
    const { lines, subtotal } = await this.resolveCartLines(ctx.tenantId, items)
    const currency = lines[0]?.product.currency ?? 'TND'

    return {
      items: lines.map((line) => ({
        storefrontProductId: line.product.id,
        title: line.product.title,
        qty: line.qty,
        salePrice: line.salePrice,
        lineTotal: line.lineTotal,
        currency: line.product.currency,
        inStock: line.inStock,
        stockQty: line.stockQty,
        availableQty: line.stockQty,
      })),
      currency,
      subtotal,
      total: subtotal,
    }
  }

  private async assertWebsiteCheckoutRateLimit(shopDomain: string): Promise<void> {
    const since = new Date(Date.now() - CHECKOUT_WEBSITE_RATE_WINDOW_MS)
    const count = await this.prisma.manualCodOrder.count({
      where: { shopDomain, createdAt: { gte: since } },
    })
    if (count >= CHECKOUT_WEBSITE_RATE_LIMIT) this.rateLimited()
  }

  async checkout(
    ctx: StorefrontPublicContext,
    dto: PublicCheckoutDto,
    clientIp?: string,
  ): Promise<CheckoutConfirmationDto> {
    if (dto._honeypot?.trim()) {
      this.badRequest('Invalid request.')
    }

    if (!isValidTunisianPhone(dto.customer.phone)) {
      this.badRequest('Numéro de téléphone tunisien invalide.')
    }

    const turnstileOk = await verifyTurnstileIfConfigured(
      this.config,
      dto.cfTurnstileToken,
      clientIp,
    )
    if (!turnstileOk) {
      this.badRequest('Vérification anti-bot échouée.')
    }

    const website = await this.prisma.website.findFirst({
      where: { id: ctx.websiteId, tenantId: ctx.tenantId, status: 'PUBLISHED' },
      select: {
        id: true,
        tenantId: true,
        name: true,
        subdomain: true,
        channelIntegrationId: true,
      },
    })
    if (!website) {
      throw new StorefrontPublicException('STOREFRONT_NOT_FOUND')
    }

    const channelIntegrationId =
      await this.websiteChannel.ensureChannelForWebsite(website)
    const normalizedShopDomain = websiteStorefrontShopDomain(website.id)

    const idempotencyKey = dto.idempotencyKey?.trim()
    if (idempotencyKey) {
      const existing = await this.prisma.storefrontCheckoutIdempotency.findUnique({
        where: {
          websiteId_idempotencyKey: {
            websiteId: website.id,
            idempotencyKey,
          },
        },
      })
      if (existing) {
        const manual = await this.prisma.manualCodOrder.findFirst({
          where: {
            shopDomain: existing.shopDomain,
            syntheticOrderId: existing.syntheticOrderId,
          },
          select: { totalPriceTnd: true, currency: true },
        })
        return {
          orderReference: existing.orderReference,
          message: 'Merci ! Votre commande a bien été reçue.',
          currency: manual?.currency ?? 'TND',
          total: manual ? Number(manual.totalPriceTnd) : 0,
        }
      }
    }

    await this.assertWebsiteCheckoutRateLimit(normalizedShopDomain)

    const { lines, subtotal } = await this.resolveCartLines(ctx.tenantId, dto.items, {
      enforceStock: true,
    })

    const normalizedPhone = this.crm.normalizePhone(dto.customer.phone)
    const { customerFirstName, customerLastName } = this.splitCustomerName(
      dto.customer.name,
    )

    const rawPayload = {
      customer: dto.customer,
      items: dto.items,
      notes: dto.notes ?? null,
      utmSource: dto.utmSource ?? null,
      utmMedium: dto.utmMedium ?? null,
      utmCampaign: dto.utmCampaign ?? null,
      clientTotal: dto.clientTotal ?? null,
      subdomain: ctx.subdomain,
    }

    const lineItemsForOrder = lines.map((line) => ({
      title: line.product.title,
      quantity: line.qty,
      sourceVariantId: line.product.id,
    }))

    const notesParts = [dto.notes?.trim()].filter(Boolean)
    const utmBits = [
      dto.utmSource?.trim() ? `utm_source=${dto.utmSource.trim()}` : null,
      dto.utmMedium?.trim() ? `utm_medium=${dto.utmMedium.trim()}` : null,
      dto.utmCampaign?.trim() ? `utm_campaign=${dto.utmCampaign.trim()}` : null,
    ].filter(Boolean)
    if (utmBits.length > 0) notesParts.push(utmBits.join(' '))
    const notes = notesParts.join('\n') || undefined

    const created = await this.shopify.createStorefrontPublicCodOrder({
      tenantId: ctx.tenantId,
      channelIntegrationId,
      shopDomain: normalizedShopDomain,
      sourceLabel: 'Storefront',
      customerFirstName,
      customerLastName,
      email: dto.customer.email,
      customerPhone: normalizedPhone,
      address1: dto.customer.address,
      city: dto.customer.city,
      zip: dto.customer.zip,
      notes,
      totalPriceTnd: subtotal,
      lineItems: lineItemsForOrder,
      updatedById: 'storefront',
      updatedByName: 'Boutique en ligne',
    })

    if (idempotencyKey) {
      await this.prisma.storefrontCheckoutIdempotency.create({
        data: {
          tenantId: ctx.tenantId,
          websiteId: website.id,
          idempotencyKey,
          shopDomain: normalizedShopDomain,
          syntheticOrderId: created.syntheticOrderId,
          orderReference: created.orderReference,
        },
      })
    }

    const response: CheckoutConfirmationDto = {
      orderReference: created.orderReference,
      message: 'Merci ! Votre commande a bien été reçue.',
      currency: 'TND',
      total: subtotal,
    }

    void this.audit.log({
      tenantId: ctx.tenantId,
      action: 'storefront.checkout',
      description: `Commande COD vitrine ${created.orderReference}`,
      method: 'POST',
      path: '/public/checkout',
      entityType: 'CodOrderConfirmation',
      entityId: created.confirmationId,
      metadata: {
        websiteId: ctx.websiteId,
        subdomain: ctx.subdomain,
        orderReference: created.orderReference,
        lineCount: lines.length,
        totalTnd: subtotal,
        rawPayload: rawPayload as unknown as Prisma.JsonObject,
      },
    })

    return response
  }
}
