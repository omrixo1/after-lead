import { BadRequestException, Injectable } from '@nestjs/common'

import { apiMessage, apiReason, apiReasonFromError, type ApiReasonFields } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { withUniqueSkus } from './sku-uniqueness'
import { StockService } from './stock.service'
import { brandListingTitle } from './brand-listing.util'
import { NOT_HELD_LEVEL } from './stock-position'

export type ImportProductRow = {
  line: number
  title?: string
  variantTitle?: string
  sku?: string
  barcode?: string
  price?: number | string
  costPrice?: number | string
  category?: string
  stock?: number | string
}

export type ImportProductsResult = {
  total: number
  created: number
  updated: number
  errors: Array<{ line: number } & ApiReasonFields>
}

/** Prix importé : accepte « 12,5 », « 12.5 », « 12 » ; null si illisible. */
export function parseImportPrice(raw: number | string | undefined): number | null {
  if (raw == null || raw === '') return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  const normalized = raw.replace(/\s/g, '').replace(',', '.')
  const value = Number(normalized)
  return Number.isFinite(value) ? value : null
}

/** Quantité importée : entier positif ou null. */
export function parseImportQty(raw: number | string | undefined): number | null {
  const value = parseImportPrice(raw)
  if (value == null) return null
  const qty = Math.floor(value)
  return qty > 0 ? qty : null
}

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? '' : String(value)
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Écritures du Catalogue (Produits → Catalogue) : création manuelle d’un
 * produit (variantes + stock initial), import structuré depuis un fichier
 * (mapping fait côté interface) et export CSV réimportable.
 */
@Injectable()
export class ProductCatalogWriteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
  ) {}

  async createProduct(
    tenantId: string,
    actorUserId: string | undefined,
    input: {
      title: string
      description?: string | null
      imageUrl?: string | null
      categoryId?: string | null
      variants: Array<{
        title?: string
        sku?: string | null
        barcode?: string | null
        price?: number
        costPrice?: number | null
      }>
      stock?: Array<{ variantIndex: number; warehouseId: string; qty: number }>
    },
  ): Promise<{ id: string }> {
    const title = input.title?.trim()
    if (!title) throw new BadRequestException(apiMessage('inventory.productNameRequired'))
    const variants = (input.variants ?? []).filter(
      (v) => v && (v.sku?.trim() || v.title?.trim() || v.barcode?.trim()),
    )
    if (variants.length === 0) {
      throw new BadRequestException(apiMessage('inventory.addOneVariant'))
    }
    const skus = variants.map((v) => v.sku?.trim() || null)
    const seen = new Set<string>()
    for (const sku of skus) {
      if (!sku) continue
      if (seen.has(sku)) throw new BadRequestException(apiMessage('inventory.skuDuplicateInForm', { sku }))
      seen.add(sku)
    }
    for (const variant of variants) {
      if (variant.price != null && (!Number.isFinite(variant.price) || variant.price < 0)) {
        throw new BadRequestException(apiMessage('inventory.pricePositive'))
      }
      if (
        variant.costPrice != null &&
        (!Number.isFinite(variant.costPrice) || variant.costPrice < 0)
      ) {
        throw new BadRequestException(apiMessage('inventory.costPositive'))
      }
    }
    if (input.categoryId) {
      const category = await this.prisma.productCategory.findFirst({
        where: { id: input.categoryId, tenantId },
      })
      if (!category) throw new BadRequestException(apiMessage('inventory.categoryNotFound'))
      if (category.archivedAt) throw new BadRequestException(apiMessage('inventory.categoryArchived'))
    }
    const wantedSkus = skus.filter((s): s is string => Boolean(s))

    // SKU uniqueness (« SKU déjà utilisé par <produit> »): check + insert in one transaction under per-SKU advisory locks.
    const product = await withUniqueSkus(this.prisma, { tenantId, skus: wantedSkus }, (tx) => tx.product.create({
      data: {
        tenantId,
        title,
        description: input.description?.trim() ? input.description.trim() : null,
        imageUrl: input.imageUrl?.trim() ? input.imageUrl.trim() : null,
        categoryId: input.categoryId ?? null,
        variants: {
          create: variants.map((variant) => ({
            tenantId,
            title: variant.title?.trim() ?? '',
            sku: variant.sku?.trim() ? variant.sku.trim() : null,
            barcode: variant.barcode?.trim() ? variant.barcode.trim() : null,
            price: variant.price ?? 0,
            costPrice: variant.costPrice ?? null,
          })),
        },
      },
      include: { variants: { select: { id: true, title: true, price: true } } },
    }))

    const defaultBoutique = await this.prisma.boutique.findFirst({
      where: { tenantId, isDefault: true },
      select: { id: true },
    })
    if (defaultBoutique) {
      const imageUrl = input.imageUrl?.trim() ? input.imageUrl.trim() : null
      await this.prisma.brandListing.createMany({
        data: product.variants.map((variant, i) => ({
          tenantId,
          boutiqueId: defaultBoutique.id,
          variantId: variant.id,
          title: brandListingTitle(title, variants[i]?.title?.trim() || variant.title),
          price: Number(variant.price) || 0,
          imageUrl,
        })),
        skipDuplicates: true,
      })
    }

    // Stock initial : une réception par emplacement (mouvements tracés).
    const lines = (input.stock ?? []).filter(
      (line) => line.qty > 0 && product.variants[line.variantIndex],
    )
    const byWarehouse = new Map<string, Array<{ variantId: string; qty: number }>>()
    for (const line of lines) {
      const variant = product.variants[line.variantIndex]!
      const list = byWarehouse.get(line.warehouseId) ?? []
      list.push({ variantId: variant.id, qty: Math.floor(line.qty) })
      byWarehouse.set(line.warehouseId, list)
    }
    for (const [warehouseId, whLines] of byWarehouse) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { id: warehouseId, tenantId },
        select: { id: true },
      })
      if (!warehouse) continue
      await this.stock.receive({
        tenantId,
        lines: whLines,
        reason: storedReason('productCreated').reason,
        actorUserId,
        warehouseId,
      })
    }
    return { id: product.id }
  }

  /**
   * Import catalogue : upsert par SKU (unique par tenant). Le mapping des
   * colonnes est fait par l’interface ; chaque ligne rapporte son erreur.
   */
  async importProducts(
    tenantId: string,
    actorUserId: string | undefined,
    rows: ImportProductRow[],
  ): Promise<ImportProductsResult> {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestException(apiMessage('inventory.importNoRows'))
    }
    if (rows.length > 2000) {
      throw new BadRequestException(apiMessage('inventory.importMax2000'))
    }
    const result: ImportProductsResult = { total: rows.length, created: 0, updated: 0, errors: [] }

    // Cache catégories par nom normalisé (créées à la volée).
    const categoryCache = new Map<string, string>()
    const resolveCategoryId = async (raw?: string): Promise<string | null> => {
      const name = raw?.trim()
      if (!name) return null
      const key = name.toLowerCase()
      const cached = categoryCache.get(key)
      if (cached) return cached
      const found = await this.prisma.productCategory.findFirst({
        where: { tenantId, name: { equals: name, mode: 'insensitive' } },
        select: { id: true },
      })
      if (found) {
        categoryCache.set(key, found.id)
        return found.id
      }
      const createdCategory = await this.prisma.productCategory.create({
        data: { tenantId, name },
        select: { id: true },
      })
      categoryCache.set(key, createdCategory.id)
      return createdCategory.id
    }

    let defaultWarehouseId: string | null = null
    const getDefaultWarehouseId = async (): Promise<string | null> => {
      if (defaultWarehouseId !== null) return defaultWarehouseId || null
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { tenantId, archivedAt: null },
        orderBy: [{ isDefault: 'desc' }, { priority: 'asc' }],
        select: { id: true },
      })
      defaultWarehouseId = warehouse?.id ?? ''
      return defaultWarehouseId || null
    }

    for (const row of rows) {
      const line = row.line ?? 0
      try {
        const sku = row.sku?.trim()
        if (!sku) {
          result.errors.push({ line, ...apiReason('inventory.importSkuMissing') })
          continue
        }
        const price = parseImportPrice(row.price)
        if (row.price != null && row.price !== '' && price == null) {
          result.errors.push({ line, ...apiReason('inventory.importPriceUnreadable', { price: String(row.price) }) })
          continue
        }
        if (price != null && price < 0) {
          result.errors.push({ line, ...apiReason('inventory.importPriceNegative') })
          continue
        }
        const costPrice = parseImportPrice(row.costPrice)
        const qty = parseImportQty(row.stock)
        const categoryId = await resolveCategoryId(row.category)
        // Lookup + write under the per-SKU advisory lock: two simultaneous imports of a new SKU cannot both create it.
        const outcome = await withUniqueSkus(
          this.prisma,
          { tenantId, skus: [sku], check: false },
          async (tx): Promise<{ kind: 'ambiguous' } | { kind: 'nameMissing' } | { kind: 'ok'; variantId: string; created: boolean }> => {
            const owners = await tx.variant.findMany({
              where: { tenantId, sku, isBundle: false, requiresShipping: true },
              select: { id: true, productId: true },
              take: 2,
            })
            // Several items share this SKU (see « Conflits SKU »): never guess which one the row is about.
            if (owners.length > 1) return { kind: 'ambiguous' }
            const existing = owners[0] ?? null
            if (existing) {
              await tx.variant.update({
                where: { id: existing.id },
                data: {
                  ...(row.variantTitle?.trim() ? { title: row.variantTitle.trim() } : {}),
                  ...(row.barcode?.trim() ? { barcode: row.barcode.trim() } : {}),
                  ...(price != null ? { price } : {}),
                  ...(costPrice != null ? { costPrice } : {}),
                },
              })
              if (categoryId) {
                await tx.product.update({ where: { id: existing.productId }, data: { categoryId } })
              }
              return { kind: 'ok', variantId: existing.id, created: false }
            }
            const title = row.title?.trim()
            if (!title) return { kind: 'nameMissing' }
            const product = await tx.product.create({
              data: {
                tenantId,
                title,
                categoryId,
                variants: {
                  create: [
                    {
                      tenantId,
                      title: row.variantTitle?.trim() ?? '',
                      sku,
                      barcode: row.barcode?.trim() ? row.barcode.trim() : null,
                      price: price ?? 0,
                      costPrice,
                    },
                  ],
                },
              },
              include: { variants: { select: { id: true } } },
            })
            return { kind: 'ok', variantId: product.variants[0]!.id, created: true }
          },
        )
        if (outcome.kind === 'ambiguous') {
          result.errors.push({ line, ...apiReason('inventory.importSkuAmbiguous', { sku }) })
          continue
        }
        if (outcome.kind === 'nameMissing') {
          result.errors.push({ line, ...apiReason('inventory.importNameMissing') })
          continue
        }
        const variantId = outcome.variantId
        if (outcome.created) result.created += 1
        else result.updated += 1

        if (qty) {
          const warehouseId = await getDefaultWarehouseId()
          if (warehouseId) {
            await this.stock.receive({
              tenantId,
              lines: [{ variantId, qty }],
              reason: storedReason('catalogImport').reason,
              actorUserId,
              warehouseId,
            })
          }
        }
      } catch (err) {
        result.errors.push({ line, ...apiReasonFromError(err) })
      }
    }
    return result
  }

  /** Export CSV réimportable (une ligne par variante). */
  async exportCsv(tenantId: string): Promise<{ csv: string; count: number }> {
    const products = await this.prisma.product.findMany({
      where: { tenantId },
      orderBy: { title: 'asc' },
      include: {
        category: { select: { name: true } },
        variants: {
          orderBy: { createdAt: 'asc' },
          include: {
            levels: {
              where: { warehouse: { archivedAt: null }, ...NOT_HELD_LEVEL },
              select: { onHand: true, reserved: true },
            },
          },
        },
      },
    })
    const header = [
      'title',
      'variant',
      'sku',
      'barcode',
      'price',
      'cost',
      'category',
      'stock_available',
      'stock_on_hand',
    ]
    const lines: string[] = [header.join(';')]
    let count = 0
    for (const product of products) {
      for (const variant of product.variants) {
        const onHand = variant.levels.reduce((sum, level) => sum + level.onHand, 0)
        const reserved = variant.levels.reduce((sum, level) => sum + level.reserved, 0)
        lines.push(
          [
            csvCell(product.title),
            csvCell(variant.title),
            csvCell(variant.sku),
            csvCell(variant.barcode),
            csvCell(Number(variant.price)),
            csvCell(variant.costPrice != null ? Number(variant.costPrice) : null),
            csvCell(product.category?.name ?? null),
            csvCell(Math.max(0, onHand - reserved)),
            csvCell(onHand),
          ].join(';'),
        )
        count += 1
      }
    }
    return { csv: lines.join('\n'), count }
  }
}
