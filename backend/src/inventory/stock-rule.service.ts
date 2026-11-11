import { BadRequestException, Injectable } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import {
  STOCK_BUCKETS,
  STOCK_RULE_ACTIONS,
  ruleMovement,
  ruleSentence,
  validateStockRuleSet,
  type StockRuleAction,
  type StockRuleRow,
} from '../orders/stock-rule-defs'
import { ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'
import { PrismaService } from '../prisma/prisma.service'
import { seedDefaultStockRules } from '../tenant/tenant-seed'

type Tx = Prisma.TransactionClient | PrismaService

export type StockRuleView = StockRuleRow & {
  triggerLabel: string
  sentence: string
  movement: ReturnType<typeof ruleMovement>
}

/**
 * Règles de stock déclaratives (table StockRule) : règles par défaut semées
 * au provisioning du tenant (+ migration), CRUD validé, et versionnage
 * compatible avec le mécanisme existant (stockRuleVersion figée par
 * commande + historique). Les lectures ne sèment pas ; seuls le
 * provisioning et les chemins d’écriture qui appliquent les règles
 * appellent l’upsert idempotent `ensureDefaultRules`.
 */
@Injectable()
export class StockRuleService {
  constructor(private readonly prisma: PrismaService) {}

  private toRow(rule: {
    id: string
    triggerStageId: string | null
    triggerStatus: OrderStatus | null
    action: string
    fromBucket: string | null
    toBucket: string | null
    undoPrevious: boolean
    enabled: boolean
    isDefault: boolean
    position: number
  }): StockRuleRow {
    return {
      id: rule.id,
      triggerStageId: rule.triggerStageId,
      triggerStatus: rule.triggerStatus,
      action: rule.action as StockRuleAction,
      fromBucket: (rule.fromBucket as StockRuleRow['fromBucket']) ?? null,
      toBucket: (rule.toBucket as StockRuleRow['toBucket']) ?? null,
      undoPrevious: rule.undoPrevious,
      enabled: rule.enabled,
      isDefault: rule.isDefault,
      position: rule.position,
    }
  }

  /** Crée les règles par défaut si le tenant n'en a aucune (idempotent,
   * sûr en concurrence — voir tenant-seed). */
  async ensureDefaultRules(tenantId: string, db: Tx = this.prisma): Promise<void> {
    await seedDefaultStockRules(db, tenantId)
  }

  /** Lecture pure : aucune création (le semis a lieu au provisioning). */
  async listRules(tenantId: string, db: Tx = this.prisma): Promise<StockRuleRow[]> {
    const rows = await db.stockRule.findMany({
      where: { tenantId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    })
    return rows.map((r) => this.toRow(r))
  }

  async listViews(tenantId: string): Promise<{ items: StockRuleView[]; version: number }> {
    const rules = await this.listRules(tenantId)
    const stageIds = rules.map((r) => r.triggerStageId).filter((v): v is string => Boolean(v))
    const stages = stageIds.length
      ? await this.prisma.orderStage.findMany({
          where: { id: { in: stageIds } },
          select: { id: true, name: true },
        })
      : []
    const stageName = new Map(stages.map((s) => [s.id, s.name]))
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { stockRuleVersion: true },
    })
    return {
      version: settings?.stockRuleVersion ?? 1,
      items: rules.map((rule) => {
        const triggerLabel = rule.triggerStageId
          ? stageName.get(rule.triggerStageId) ?? 'Étape supprimée'
          : rule.triggerStatus
            ? ORDER_STATUS_LABEL_FR[rule.triggerStatus] ?? rule.triggerStatus
            : '—'
        return {
          ...rule,
          triggerLabel,
          sentence: ruleSentence(rule, triggerLabel),
          movement: ruleMovement(rule),
        }
      }),
    }
  }

  /**
   * Règles applicables à une commande selon sa version figée :
   * snapshot de règles si la version en a un, sinon null (= ancien preset).
   */
  async rulesForOrderVersion(
    db: Tx,
    tenantId: string,
    orderVersion: number | null,
    currentVersion: number,
    historyRaw: unknown,
  ): Promise<StockRuleRow[] | null> {
    if (orderVersion == null || orderVersion >= currentVersion) {
      // Chemin d’écriture (transition de commande) : garantir le jeu de
      // règles courant via l’upsert idempotent, puis le relire.
      await this.ensureDefaultRules(tenantId, db)
      return this.listRules(tenantId, db)
    }
    const history = Array.isArray(historyRaw) ? historyRaw : []
    const snapshot = history[orderVersion - 1] as
      | { kind?: string; rules?: unknown }
      | undefined
    if (snapshot && snapshot.kind === 'rules' && Array.isArray(snapshot.rules)) {
      return (snapshot.rules as Array<Record<string, unknown>>).map((r, i) => ({
        id: `snapshot-${i}`,
        triggerStageId: (r.triggerStageId as string | null) ?? null,
        triggerStatus: (r.triggerStatus as OrderStatus | null) ?? null,
        action: (r.action as StockRuleAction) ?? 'NONE',
        fromBucket: (r.fromBucket as StockRuleRow['fromBucket']) ?? null,
        toBucket: (r.toBucket as StockRuleRow['toBucket']) ?? null,
        undoPrevious: Boolean(r.undoPrevious),
        enabled: r.enabled !== false,
        isDefault: Boolean(r.isDefault),
        position: Number(r.position ?? i * 10),
      }))
    }
    // Version antérieure au modèle par règles : l'ancien preset s'applique.
    return null
  }

  private async stageStatusResolver(tenantId: string, db: Tx) {
    const stages = await db.orderStage.findMany({
      where: { tenantId },
      select: { id: true, globalStatus: true },
    })
    const map = new Map(stages.map((s) => [s.id, s.globalStatus as OrderStatus]))
    return (stageId: string) => map.get(stageId) ?? null
  }

  private async assertValidSet(tenantId: string, candidate: StockRuleRow[], db: Tx) {
    const resolve = await this.stageStatusResolver(tenantId, db)
    const problem = validateStockRuleSet(candidate, resolve)
    if (problem) throw new BadRequestException(problem)
  }

  /** Après chaque mutation : snapshot + incrément (commandes futures seulement). */
  private async bumpVersion(tenantId: string, previous: StockRuleRow[], db: Tx) {
    const settings = await db.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId },
      update: {},
    })
    const history = (
      Array.isArray(settings.stockRuleHistory) ? [...settings.stockRuleHistory] : []
    ) as Prisma.InputJsonValue[]
    history[Math.max(0, settings.stockRuleVersion - 1)] = {
      kind: 'rules',
      rules: JSON.parse(JSON.stringify(previous)) as Prisma.InputJsonValue,
    }
    await db.tenantInventorySettings.update({
      where: { tenantId },
      data: {
        stockRuleHistory: history,
        stockRuleVersion: settings.stockRuleVersion + 1,
      },
    })
  }

  private normalizeInput(input: {
    triggerStageId?: string | null
    triggerStatus?: OrderStatus | null
    action: string
    fromBucket?: string | null
    toBucket?: string | null
    undoPrevious?: boolean
    enabled?: boolean
  }): Omit<StockRuleRow, 'id' | 'isDefault' | 'position'> {
    if (!STOCK_RULE_ACTIONS.includes(input.action as StockRuleAction)) {
      throw new BadRequestException(apiMessage('inventory.ruleUnknownAction'))
    }
    if (input.action === 'CUSTOM') {
      const from = input.fromBucket ?? ''
      const to = input.toBucket ?? ''
      if (!STOCK_BUCKETS.includes(from as never) || !STOCK_BUCKETS.includes(to as never)) {
        throw new BadRequestException(apiMessage('inventory.ruleInvalidBuckets'))
      }
      if (from === to) {
        throw new BadRequestException(apiMessage('inventory.ruleSameBucket'))
      }
    }
    if (!input.triggerStageId && !input.triggerStatus) {
      throw new BadRequestException(apiMessage('inventory.ruleTriggerRequired'))
    }
    return {
      triggerStageId: input.triggerStageId ?? null,
      triggerStatus: input.triggerStageId ? null : (input.triggerStatus ?? null),
      action: input.action as StockRuleAction,
      fromBucket: (input.fromBucket as StockRuleRow['fromBucket']) ?? null,
      toBucket: (input.toBucket as StockRuleRow['toBucket']) ?? null,
      undoPrevious: Boolean(input.undoPrevious),
      enabled: input.enabled !== false,
    }
  }

  async createRule(
    tenantId: string,
    input: Parameters<StockRuleService['normalizeInput']>[0],
  ): Promise<StockRuleView> {
    const data = this.normalizeInput(input)
    if (data.triggerStageId) {
      const stage = await this.prisma.orderStage.findFirst({
        where: { id: data.triggerStageId, tenantId },
        select: { id: true },
      })
      if (!stage) throw new BadRequestException(apiMessage('inventory.ruleTriggerNotFound'))
    }
    const previous = await this.listRules(tenantId)
    const candidate: StockRuleRow = { id: 'new', isDefault: false, position: 999, ...data }
    await this.assertValidSet(tenantId, [...previous, candidate], this.prisma)
    const maxPosition = previous.reduce((m, r) => Math.max(m, r.position), 0)
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.stockRule.create({
        data: { tenantId, ...data, position: maxPosition + 10 },
      })
      await this.bumpVersion(tenantId, previous, tx)
      return row
    })
    const views = await this.listViews(tenantId)
    return views.items.find((v) => v.id === created.id)!
  }

  async updateRule(
    tenantId: string,
    ruleId: string,
    input: Partial<Parameters<StockRuleService['normalizeInput']>[0]>,
  ): Promise<StockRuleView> {
    const existing = await this.prisma.stockRule.findFirst({ where: { id: ruleId, tenantId } })
    if (!existing) throw new BadRequestException(apiMessage('inventory.ruleNotFound'))
    const previous = await this.listRules(tenantId)
    const merged = this.normalizeInput({
      triggerStageId: input.triggerStageId !== undefined ? input.triggerStageId : existing.triggerStageId,
      triggerStatus: input.triggerStatus !== undefined ? input.triggerStatus : existing.triggerStatus,
      action: input.action ?? existing.action,
      fromBucket: input.fromBucket !== undefined ? input.fromBucket : existing.fromBucket,
      toBucket: input.toBucket !== undefined ? input.toBucket : existing.toBucket,
      undoPrevious: input.undoPrevious !== undefined ? input.undoPrevious : existing.undoPrevious,
      enabled: input.enabled !== undefined ? input.enabled : existing.enabled,
    })
    if (merged.triggerStageId) {
      const stage = await this.prisma.orderStage.findFirst({
        where: { id: merged.triggerStageId, tenantId },
        select: { id: true },
      })
      if (!stage) throw new BadRequestException(apiMessage('inventory.ruleTriggerNotFound'))
    }
    const candidate = previous.map((r) => (r.id === ruleId ? { ...r, ...merged } : r))
    await this.assertValidSet(tenantId, candidate, this.prisma)
    await this.prisma.$transaction(async (tx) => {
      await tx.stockRule.update({ where: { id: ruleId }, data: merged })
      await this.bumpVersion(tenantId, previous, tx)
    })
    const views = await this.listViews(tenantId)
    return views.items.find((v) => v.id === ruleId)!
  }

  async deleteRule(tenantId: string, ruleId: string): Promise<{ ok: true }> {
    const existing = await this.prisma.stockRule.findFirst({ where: { id: ruleId, tenantId } })
    if (!existing) throw new BadRequestException(apiMessage('inventory.ruleNotFound'))
    const previous = await this.listRules(tenantId)
    const candidate = previous.filter((r) => r.id !== ruleId)
    await this.assertValidSet(tenantId, candidate, this.prisma)
    await this.prisma.$transaction(async (tx) => {
      await tx.stockRule.delete({ where: { id: ruleId } })
      await this.bumpVersion(tenantId, previous, tx)
    })
    return { ok: true }
  }
}
