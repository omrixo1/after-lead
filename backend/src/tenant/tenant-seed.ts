import {
  Prisma,
  type Boutique,
  type PrismaClient,
  type SalesChannel,
  type Warehouse,
} from '@prisma/client'

import { usableLogoUrl } from '@afterlead/shared'

import { seedWarehouseLocations } from '../inventory/wms-location.service'
import { seedOrderStages } from '../orders/order-stages'
import { DEFAULT_STOCK_RULE_DEFS } from '../orders/stock-rule-defs'

/**
 * Kit de semis d’un tenant (boutique par défaut, canal système « Manuel »,
 * entrepôt principal, étapes, règles de stock par défaut).
 *
 * Appelé au provisioning du tenant (inscription, création plateforme) et
 * par la migration pour l’existant. Les lectures (GET) ne sèment JAMAIS :
 * chaque fonction ci-dessous est un upsert idempotent sûr en concurrence —
 * les contraintes uniques partielles posées par la migration
 * 20261021180000_manual_system_channel rendent les doublons impossibles,
 * et un perdant de course (P2002) relit simplement la ligne gagnante.
 */

type Db = Prisma.TransactionClient | PrismaClient

function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
}

/** Boutique par défaut du tenant (créée depuis Entreprise si absente). */
export async function ensureDefaultBoutique(db: Db, tenantId: string): Promise<Boutique> {
  const existing = await db.boutique.findFirst({
    where: { tenantId, isDefault: true },
    orderBy: { createdAt: 'asc' },
  })
  if (existing) return existing

  const any = await db.boutique.findFirst({
    where: { tenantId },
    orderBy: { createdAt: 'asc' },
  })
  if (any) {
    try {
      return await db.boutique.update({ where: { id: any.id }, data: { isDefault: true } })
    } catch (e) {
      if (!isUniqueViolation(e)) throw e
      // Un concurrent a posé le défaut entre-temps : relire le gagnant.
      const winner = await db.boutique.findFirst({
        where: { tenantId, isDefault: true },
        orderBy: { createdAt: 'asc' },
      })
      if (winner) return winner
      throw e
    }
  }

  const [company, tenant] = await Promise.all([
    db.tenantCompany.findUnique({ where: { tenantId } }),
    db.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
  ])
  const name =
    company?.tradeName?.trim() || company?.legalName?.trim() || tenant?.name || 'Boutique'
  try {
    return await db.boutique.create({
      data: { tenantId, name, logo: usableLogoUrl(company?.logo), isDefault: true },
    })
  } catch (e) {
    if (!isUniqueViolation(e)) throw e
    const winner = await db.boutique.findFirst({
      where: { tenantId, isDefault: true },
      orderBy: { createdAt: 'asc' },
    })
    if (winner) return winner
    throw e
  }
}

/**
 * Canal système « Manuel » : exactement un par tenant (contrainte unique
 * partielle tenantId + integration='manual' hors archivés). Ne jamais le
 * créer ailleurs qu’ici.
 */
export async function ensureSystemManualChannel(
  db: Db,
  tenantId: string,
  boutiqueId: string,
): Promise<SalesChannel> {
  const existing = await db.salesChannel.findFirst({
    where: { tenantId, integration: 'manual', archivedAt: null },
    orderBy: { createdAt: 'asc' },
  })
  if (existing) return existing
  try {
    return await db.salesChannel.create({
      data: {
        tenantId,
        boutiqueId,
        name: 'Manuel',
        integration: 'manual',
        isDefault: true,
        active: true,
      },
    })
  } catch (e) {
    if (!isUniqueViolation(e)) throw e
    // Course perdue : un autre appel a créé le canal système. Le relire.
    const winner = await db.salesChannel.findFirst({
      where: { tenantId, integration: 'manual', archivedAt: null },
      orderBy: { createdAt: 'asc' },
    })
    if (winner) return winner
    throw e
  }
}

/**
 * Canal système « Point de vente » : exactement un par tenant (hors archivés).
 * Non supprimable, non créable via l’API canaux.
 */
export async function ensureSystemPosChannel(
  db: Db,
  tenantId: string,
  boutiqueId: string,
): Promise<SalesChannel> {
  const existing = await db.salesChannel.findFirst({
    where: { tenantId, integration: 'pos', archivedAt: null },
    orderBy: { createdAt: 'asc' },
  })
  if (existing) return existing
  try {
    return await db.salesChannel.create({
      data: {
        tenantId,
        boutiqueId,
        name: 'Point de vente',
        integration: 'pos',
        isDefault: false,
        active: true,
      },
    })
  } catch (e) {
    if (!isUniqueViolation(e)) throw e
    const winner = await db.salesChannel.findFirst({
      where: { tenantId, integration: 'pos', archivedAt: null },
      orderBy: { createdAt: 'asc' },
    })
    if (winner) return winner
    throw e
  }
}

/**
 * Boutique par défaut + canaux système, et garantie qu’un canal par défaut
 * existe (le « Manuel » le devient si aucun autre ne l’est).
 */
export async function ensureCommerceDefaults(
  db: Db,
  tenantId: string,
): Promise<{ boutique: Boutique; manualChannel: SalesChannel; posChannel: SalesChannel }> {
  const boutique = await ensureDefaultBoutique(db, tenantId)
  let manual = await ensureSystemManualChannel(db, tenantId, boutique.id)
  const posChannel = await ensureSystemPosChannel(db, tenantId, boutique.id)

  const defaultChannel = await db.salesChannel.findFirst({
    where: { tenantId, isDefault: true },
    orderBy: { createdAt: 'asc' },
  })
  if (!defaultChannel) {
    try {
      manual = await db.salesChannel.update({
        where: { id: manual.id },
        data: { isDefault: true },
      })
    } catch (e) {
      if (!isUniqueViolation(e)) throw e
      // Un autre canal est devenu le défaut entre-temps : c’est gagné aussi.
    }
  }
  return { boutique, manualChannel: manual, posChannel }
}

/** Entrepôt principal (code MAIN, unique par tenant) : upsert idempotent. */
export async function ensureDefaultWarehouseRow(db: Db, tenantId: string): Promise<Warehouse> {
  const existing = await db.warehouse.findFirst({
    where: { tenantId, isDefault: true, archivedAt: null },
  })
  if (existing) return existing
  const anyDefault = await db.warehouse.findFirst({
    where: { tenantId, isDefault: true },
  })
  if (anyDefault) {
    return db.warehouse.update({
      where: { id: anyDefault.id },
      data: { archivedAt: null, active: true },
    })
  }
  try {
    const created = await db.warehouse.create({
      data: {
        tenantId,
        name: 'Entrepôt principal',
        code: 'MAIN',
        isDefault: true,
        active: true,
        priority: 0,
      },
    })
    await seedWarehouseLocations(db, tenantId, created.id)
    return created
  } catch (e) {
    if (!isUniqueViolation(e)) throw e
    // Course perdue sur le code MAIN ou le défaut : relire le gagnant.
    const winner = await db.warehouse.findFirst({
      where: { tenantId, isDefault: true, archivedAt: null },
    })
    if (winner) return winner
    throw e
  }
}

/** Règles de stock par défaut (6) : createMany skipDuplicates protégé par
 * l’index unique partiel (tenant, statut, action) des règles par défaut. */
export async function seedDefaultStockRules(db: Db, tenantId: string): Promise<void> {
  const count = await db.stockRule.count({ where: { tenantId } })
  if (count > 0) return
  await db.stockRule.createMany({
    data: DEFAULT_STOCK_RULE_DEFS.map((def) => ({
      tenantId,
      triggerStatus: def.triggerStatus,
      action: def.action,
      position: def.position,
      isDefault: true,
    })),
    skipDuplicates: true,
  })
}

/** Horaires d’appel d’un nouvel espace : 09:00–21:00. Les espaces existants
 * sans ligne gardent le défaut du schéma (09:00–18:00). */
export const NEW_TENANT_CALL_HOURS = { workdayStart: '09:00', workdayEnd: '21:00' } as const

export async function seedConfirmationSettings(db: Db, tenantId: string): Promise<void> {
  await db.tenantConfirmationSettings.createMany({
    data: [{ tenantId, ...NEW_TENANT_CALL_HOURS }],
    skipDuplicates: true,
  })
}

/** Semis complet d’un tenant fraîchement provisionné (à appeler dans la
 * transaction de création du tenant). */
export async function seedTenantDefaults(db: Db, tenantId: string): Promise<void> {
  await seedOrderStages(db, tenantId)
  await ensureCommerceDefaults(db, tenantId)
  await ensureDefaultWarehouseRow(db, tenantId)
  await seedDefaultStockRules(db, tenantId)
  await seedConfirmationSettings(db, tenantId)
}
