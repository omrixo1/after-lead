import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { ProductStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { ProductsService } from './products.service'
import { WmsPrepackService } from './wms-prepack.service'
import { kitsPossibleForComponents } from './kit-availability'
import { loadComponentAvailableMap } from './kit-component-stock'
import { isKitShopifyFromState, loadKitStateMap } from './kit-state'
import { loadBundleFreeMap } from './kit-component-free'
import { kitComponentDisplayTitle } from './kit-component-title'
import { KitSnapshotService } from './kit-snapshot.service'

export type PackComponentInput = { componentVariantId: string; qty: number; free?: boolean }

/**
 * Commercial kits (= Variant.isBundle, not quantity offers) + synced WmsPackTemplate.
 * Primary path: define kit on an existing catalogue variant (Shopify or manual).
 * Secondary: create a standalone manual kit for POS / manual orders.
 */
@Injectable()
export class PacksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    @Optional() private readonly prepack?: WmsPrepackService,
    @Optional() private readonly kitSnapshot?: KitSnapshotService,
  ) {}

  async list(tenantId: string, opts?: { boutiqueId?: string; warehouseId?: string; q?: string }) {
    const q = opts?.q?.trim()
    const rows = await this.prisma.variant.findMany({
      where: {
        tenantId,
        isBundle: true,
        // « 2 pièces » variants are bundles under the hood but not commercial kits.
        isQuantityOffer: false,
        ...(opts?.boutiqueId
          ? { brandListings: { some: { boutiqueId: opts.boutiqueId } } }
          : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: 'insensitive' } },
                { sku: { contains: q, mode: 'insensitive' } },
                { barcode: { contains: q, mode: 'insensitive' } },
                { product: { title: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      include: {
        product: { select: { id: true, title: true, imageUrl: true, status: true } },
        brandListings: {
          include: { boutique: { select: { id: true, name: true } } },
        },
        mappings: {
          where: { active: true },
          select: { id: true, connection: { select: { provider: true } } },
          take: 3,
        },
        bundleComponents: {
          include: {
            componentVariant: {
              select: {
                id: true,
                title: true,
                sku: true,
                barcode: true,
                imageUrl: true,
                costPrice: true,
                product: { select: { title: true, imageUrl: true } },
              },
            },
          },
        },
        packTemplate: {
          select: {
            id: true,
            code: true,
            name: true,
            stocks: opts?.warehouseId
              ? { where: { warehouseId: opts.warehouseId }, select: { qtyParcels: true, qtyReserved: true } }
              : { select: { qtyParcels: true, qtyReserved: true } },
          },
        },
      },
    })

    // Same scope + formula as Catalogue « N kits possibles » (all warehouses).
    // warehouseId still scopes prepack stocks above; fabricables stay company-wide.
    const componentIds = rows.flatMap((r) => r.bundleComponents.map((c) => c.componentVariantId))
    const free = await loadComponentAvailableMap(this.prisma, {
      tenantId,
      variantIds: componentIds,
    })
    const kitState = await loadKitStateMap(
      this.prisma,
      tenantId,
      rows.map((r) => r.id),
    )
    const freeFlags = await loadBundleFreeMap(
      this.prisma,
      rows.map((r) => r.id),
    )

    const mixedStocks = await this.prisma.wmsPrepackStock.findMany({
      where: {
        tenantId,
        qtyParcels: { gt: 0 },
        ...(opts?.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      },
      select: {
        qtyParcels: true,
        templateId: true,
        template: { select: { name: true, lines: { select: { variantId: true } } } },
      },
    })
    const assignedTplIds = new Set(
      (
        await this.prisma.variant.findMany({
          where: { tenantId, packTemplateId: { not: null }, isBundle: true, isQuantityOffer: false },
          select: { packTemplateId: true },
        })
      )
        .map((v) => v.packTemplateId)
        .filter((id): id is string => Boolean(id)),
    )
    const staleParcelsOf = (kit: (typeof rows)[number]) => {
      const currentId = kit.packTemplate?.id ?? null
      const componentIds = new Set(kit.bundleComponents.map((c) => c.componentVariantId))
      const kitName = (kit.title || kit.product.title || '').trim().toLowerCase()
      let n = 0
      for (const s of mixedStocks) {
        if (s.template.lines.length < 2) continue
        if (s.templateId === currentId) continue
        // Still the live model of some kit: not leftover from a composition change.
        if (assignedTplIds.has(s.templateId)) continue
        const lineIds = s.template.lines.map((l) => l.variantId)
        const subset = lineIds.length > 0 && lineIds.every((id) => componentIds.has(id))
        const nameMatch = Boolean(kitName) && s.template.name.trim().toLowerCase() === kitName
        if (subset || nameMatch) n += s.qtyParcels
      }
      return n
    }

    const items = rows.map((r) => {
        const listing = r.brandListings[0] ?? null
        const prepackFree = (r.packTemplate?.stocks ?? []).reduce(
          (s, x) => s + Math.max(0, x.qtyParcels - x.qtyReserved),
          0,
        )
        const missingCost = r.bundleComponents.find(
          (c) => c.componentVariant.costPrice == null || !Number.isFinite(Number(c.componentVariant.costPrice)),
        )
        const missingCostTitle = missingCost
          ? kitComponentDisplayTitle(
              missingCost.componentVariant.product.title,
              missingCost.componentVariant.title,
              missingCost.componentVariant.sku || missingCost.componentVariantId,
            )
          : null
        const costSum = missingCostTitle
          ? null
          : r.bundleComponents.reduce(
              (s, c) => s + Number(c.componentVariant.costPrice ?? 0) * c.qty,
              0,
            )
        const price = Number(listing?.price ?? r.price)
        const componentCount = r.bundleComponents.length
        const kit = kitsPossibleForComponents(
          r.bundleComponents.map((c) => ({
            variantId: c.componentVariantId,
            qty: c.qty,
            title: kitComponentDisplayTitle(
              c.componentVariant.product.title,
              c.componentVariant.title,
              c.componentVariant.sku || '',
            ) || null,
            sku: c.componentVariant.sku,
          })),
          free,
        )
        const state = kitState.get(r.id)
        return {
          id: r.id,
          productId: r.productId,
          title: listing?.title || r.title || r.product.title,
          imageUrl: listing?.imageUrl || r.imageUrl || r.product.imageUrl,
          sku: r.sku,
          barcode: r.barcode,
          price,
          compareAtPrice:
            listing?.compareAtPrice != null
              ? Number(listing.compareAtPrice)
              : r.compareAtPrice != null
                ? Number(r.compareAtPrice)
                : null,
          active: r.product.status === ProductStatus.ACTIVE,
          boutique: listing
            ? { id: listing.boutique.id, name: listing.boutique.name }
            : null,
          components: r.bundleComponents.map((c) => ({
            variantId: c.componentVariantId,
            qty: c.qty,
            free: freeFlags.get(`${r.id}:${c.componentVariantId}`) ?? false,
            title: kitComponentDisplayTitle(
              c.componentVariant.product.title,
              c.componentVariant.title,
              c.componentVariant.sku || c.componentVariantId,
            ),
            sku: c.componentVariant.sku,
            barcode: c.componentVariant.barcode,
            imageUrl: c.componentVariant.imageUrl || c.componentVariant.product.imageUrl,
          })),
          componentCount,
          syncedFromShopify: isKitShopifyFromState(state) || r.kitSource === 'SHOPIFY',
          hasChannelMapping: r.mappings.length > 0,
          packTemplate: r.packTemplate
            ? { id: r.packTemplate.id, code: r.packTemplate.code, name: r.packTemplate.name }
            : null,
          available: kit.kitsPossible,
          kitLimiting: kit.limiting,
          prepackFree,
          marginHint: costSum == null ? null : price - costSum,
          marginMissingCost: missingCostTitle,
          openOrderCount: 0,
          oldCompositionParcels: staleParcelsOf(r),
        }
    })
    if (this.kitSnapshot) {
      for (const item of items) {
        item.openOrderCount = await this.kitSnapshot.countOpenOrders(tenantId, item.id)
      }
    }
    return { items }
  }

  /**
   * Attach kit components to an existing catalogue variant (keeps SKU / price / name).
   */
  async define(
    tenantId: string,
    actorUserId: string | null,
    body: { variantId: string; components: PackComponentInput[] },
  ) {
    const variantId = body.variantId?.trim()
    if (!variantId) throw new BadRequestException(apiMessage('common.required', { field: 'variantId' }))
    if (!body.components?.length) {
      throw new BadRequestException(apiMessage('inventory.bundleEmpty'))
    }
    const variant = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      include: { product: { select: { title: true } } },
    })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    if (variant.isQuantityOffer) {
      throw new BadRequestException(apiMessage('inventory.offerEditViaOffers'))
    }

    await this.products.setBundleComponents({
      tenantId,
      bundleVariantId: variantId,
      components: body.components,
      source: 'MANUAL',
    })

    if (this.prepack) {
      await this.prepack.upsertTemplateForBundle(tenantId, variantId, {
        name: variant.title || variant.product.title,
        actorUserId,
      })
    }
    await this.kitSnapshot?.stampMissingSnapshots(tenantId, variantId)
    await this.kitSnapshot?.auditComposition({
      tenantId,
      actorUserId,
      variantId,
      title: variant.title || variant.product.title,
      openOrderCount: (await this.kitSnapshot?.countOpenOrders(tenantId, variantId)) ?? 0,
      applyToOpenOrders: false,
      components: body.components,
    })
    return this.get(tenantId, variantId)
  }

  async get(tenantId: string, variantId: string, warehouseId?: string) {
    const list = await this.list(tenantId, { warehouseId })
    const item = list.items.find((i) => i.id === variantId)
    if (!item) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    return item
  }

  async create(
    tenantId: string,
    actorUserId: string | null,
    body: {
      title: string
      boutiqueId: string
      sku?: string | null
      barcode?: string | null
      price: number
      compareAtPrice?: number | null
      imageUrl?: string | null
      components: PackComponentInput[]
      active?: boolean
    },
  ) {
    if (!body.boutiqueId?.trim()) {
      throw new BadRequestException(apiMessage('common.required', { field: 'boutiqueId' }))
    }
    const boutique = await this.prisma.boutique.findFirst({
      where: { id: body.boutiqueId, tenantId },
    })
    if (!boutique) throw new NotFoundException(apiMessage('common.invalid', { field: 'boutiqueId' }))
    const title = body.title?.trim()
    if (!title) throw new BadRequestException(apiMessage('common.required', { field: 'title' }))
    if (body.price == null || !Number.isFinite(Number(body.price)) || Number(body.price) <= 0) {
      throw new BadRequestException(apiMessage('common.required', { field: 'price' }))
    }
    if (!body.components?.length) {
      throw new BadRequestException(apiMessage('inventory.bundleEmpty'))
    }

    const product = await this.prisma.product.create({
      data: {
        tenantId,
        title,
        imageUrl: body.imageUrl?.trim() || null,
        status: body.active === false ? ProductStatus.ARCHIVED : ProductStatus.ACTIVE,
        variants: {
          create: {
            tenantId,
            title: '',
            sku: body.sku?.trim() || null,
            barcode: body.barcode?.trim() || null,
            price: body.price,
            compareAtPrice: body.compareAtPrice ?? null,
            imageUrl: body.imageUrl?.trim() || null,
            isBundle: true,
            inventoryTracked: false,
          },
        },
      },
      include: { variants: true },
    })
    const variant = product.variants[0]!
    await this.products.setBundleComponents({
      tenantId,
      bundleVariantId: variant.id,
      components: body.components,
      source: 'MANUAL',
    })
    await this.prisma.brandListing.create({
      data: {
        tenantId,
        boutiqueId: body.boutiqueId,
        variantId: variant.id,
        title,
        price: body.price ?? 0,
        compareAtPrice: body.compareAtPrice ?? null,
        imageUrl: body.imageUrl?.trim() || null,
      },
    })
    if (this.prepack) {
      await this.prepack.upsertTemplateForBundle(tenantId, variant.id, {
        name: title,
        actorUserId,
      })
    }
    return this.get(tenantId, variant.id)
  }

  async update(
    tenantId: string,
    variantId: string,
    actorUserId: string | null,
    body: {
      title?: string
      boutiqueId?: string
      sku?: string | null
      barcode?: string | null
      price?: number
      compareAtPrice?: number | null
      imageUrl?: string | null
      components?: PackComponentInput[]
      active?: boolean
      applyToOpenOrders?: boolean
    },
  ) {
    const variant = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId, isBundle: true, isQuantityOffer: false },
      include: {
        brandListings: true,
        product: true,
      },
    })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))

    if (body.components) {
      if (variant.kitSource === 'SHOPIFY') {
        throw new BadRequestException(apiMessage('inventory.bundleSyncedReadonly'))
      }
      const openOrderCount = this.kitSnapshot
        ? await this.kitSnapshot.assertApplyChoice(tenantId, variantId, body.applyToOpenOrders)
        : 0
      await this.products.setBundleComponents({
        tenantId,
        bundleVariantId: variantId,
        components: body.components,
        source: 'MANUAL',
      })
      if (body.applyToOpenOrders) {
        await this.kitSnapshot?.resnapshotOpenOrders({ tenantId, variantId, actorUserId })
      }
      await this.kitSnapshot?.auditComposition({
        tenantId,
        actorUserId,
        variantId,
        title: variant.title || variant.product.title,
        openOrderCount,
        applyToOpenOrders: Boolean(body.applyToOpenOrders),
        components: body.components,
      })
    }

    const title = body.title?.trim()
    await this.prisma.variant.update({
      where: { id: variantId },
      data: {
        ...(body.sku !== undefined ? { sku: body.sku?.trim() || null } : {}),
        ...(body.barcode !== undefined ? { barcode: body.barcode?.trim() || null } : {}),
        ...(body.price !== undefined ? { price: body.price } : {}),
        ...(body.compareAtPrice !== undefined ? { compareAtPrice: body.compareAtPrice } : {}),
        ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl?.trim() || null } : {}),
        ...(title ? { title: '' } : {}),
      },
    })
    if (title || body.imageUrl !== undefined || body.active !== undefined) {
      await this.prisma.product.update({
        where: { id: variant.productId },
        data: {
          ...(title ? { title } : {}),
          ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl?.trim() || null } : {}),
          ...(body.active !== undefined
            ? { status: body.active ? ProductStatus.ACTIVE : ProductStatus.ARCHIVED }
            : {}),
        },
      })
    }

    const listing = variant.brandListings[0]
    if (body.boutiqueId && (!listing || listing.boutiqueId !== body.boutiqueId)) {
      const boutique = await this.prisma.boutique.findFirst({
        where: { id: body.boutiqueId, tenantId },
      })
      if (!boutique) throw new NotFoundException(apiMessage('common.invalid', { field: 'boutiqueId' }))
      if (listing) {
        await this.prisma.brandListing.delete({ where: { id: listing.id } })
      }
      await this.prisma.brandListing.create({
        data: {
          tenantId,
          boutiqueId: body.boutiqueId,
          variantId,
          title: title || listing?.title || variant.product.title,
          price: body.price ?? Number(listing?.price ?? variant.price),
          compareAtPrice:
            body.compareAtPrice !== undefined
              ? body.compareAtPrice
              : listing?.compareAtPrice != null
                ? Number(listing.compareAtPrice)
                : null,
          imageUrl:
            body.imageUrl !== undefined
              ? body.imageUrl?.trim() || null
              : listing?.imageUrl ?? null,
        },
      })
    } else if (listing) {
      await this.prisma.brandListing.update({
        where: { id: listing.id },
        data: {
          ...(title ? { title } : {}),
          ...(body.price !== undefined ? { price: body.price } : {}),
          ...(body.compareAtPrice !== undefined ? { compareAtPrice: body.compareAtPrice } : {}),
          ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl?.trim() || null } : {}),
        },
      })
    } else if (body.boutiqueId) {
      throw new BadRequestException(apiMessage('common.required', { field: 'boutiqueId' }))
    }

    if (this.prepack) {
      await this.prepack.upsertTemplateForBundle(tenantId, variantId, {
        name: title || variant.product.title,
        actorUserId,
      })
    }
    return this.get(tenantId, variantId)
  }

}
