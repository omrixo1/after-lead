import { BadRequestException, Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import type { OrderStatus, Prisma } from '@prisma/client'

import { transitionAllowed } from '../apps/core/lifecycle'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { PrismaService } from '../prisma/prisma.service'
import {
  AUTOMATION_TEMPLATES,
  automationBlocked,
  conditionsMatch,
  triggerMatches,
  type AutomationAction,
  type AutomationConditions,
  type AutomationOrderView,
  type AutomationTrigger,
} from './automation-rules'
import { appendOrderEvents, payloadRecord, productIdsFromLines } from './order-domain-events'
import { OrderTransitionService } from './order-transition.service'

type RuleRow = {
  id: string
  tenantId: string
  name: string
  trigger: Prisma.JsonValue
  conditions: Prisma.JsonValue
  actions: Prisma.JsonValue
}

@Injectable()
export class AutomationEngine {
  private readonly logger = new Logger(AutomationEngine.name)

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(forwardRef(() => OrderTransitionService))
    private readonly transitions?: OrderTransitionService,
  ) {}

  @Cron('0 */10 * * * *')
  async dwellTick() {
    await this.scanDwell().catch((err) => {
      this.logger.warn(`automations: ${err instanceof Error ? err.message : String(err)}`)
    })
  }

  async handleEvent(event: {
    id: string
    type: string
    tenantId: string
    orderId: string
    payload: Prisma.JsonValue
  }): Promise<void> {
    const payload = payloadRecord(event.payload)
    const depth = Number(payload.automationDepth ?? 0)
    const causedByRuleId = typeof payload.causedByRuleId === 'string' ? payload.causedByRuleId : null
    const rules = await this.prisma.automationRule.findMany({
      where: { tenantId: event.tenantId, enabled: true },
    })
    for (const rule of rules) {
      const trigger = rule.trigger as AutomationTrigger
      if (!triggerMatches(trigger, event.type)) continue
      await this.runRule(rule, event.orderId, {
        depth,
        causedByRuleId,
        eventId: event.id,
        dryRun: false,
      })
    }
  }

  async scanDwell(): Promise<number> {
    const rules = await this.prisma.automationRule.findMany({ where: { enabled: true } })
    let ran = 0
    for (const rule of rules) {
      const trigger = rule.trigger as AutomationTrigger
      if (trigger.type !== 'dwell') continue
      const since = new Date(Date.now() - trigger.hours * 3_600_000)
      const open = await this.prisma.orderStatusHistory.findMany({
        where: {
          exitedAt: null,
          enteredAt: { lte: since },
          ...(trigger.status ? { toStatus: trigger.status } : {}),
          order: { tenantId: rule.tenantId, ...(trigger.status ? { status: trigger.status } : {}) },
        },
        take: 50,
        select: { id: true, orderId: true, order: { select: { stageId: true } } },
      })
      for (const row of open) {
        if (trigger.stageId && row.order.stageId !== trigger.stageId) continue
        const already = await this.prisma.automationExecution.findFirst({
          where: {
            ruleId: rule.id,
            orderId: row.orderId,
            dryRun: false,
            detail: { path: ['historyId'], equals: row.id },
          },
          select: { id: true },
        })
        if (already) continue
        await this.runRule(rule, row.orderId, {
          depth: 0,
          causedByRuleId: null,
          eventId: null,
          dryRun: false,
          historyId: row.id,
        })
        ran += 1
      }
    }
    return ran
  }

  async list(tenantId: string) {
    return this.prisma.automationRule.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
      include: { executions: { orderBy: { createdAt: 'desc' }, take: 8 } },
    })
  }

  async setEnabled(tenantId: string, id: string, enabled: boolean) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, tenantId } })
    if (!rule) throw new BadRequestException('Règle introuvable')
    return this.prisma.automationRule.update({ where: { id }, data: { enabled } })
  }

  async installTemplates(tenantId: string) {
    for (const template of AUTOMATION_TEMPLATES) {
      await this.prisma.automationRule.upsert({
        where: { tenantId_templateKey: { tenantId, templateKey: template.templateKey } },
        create: {
          tenantId,
          name: template.name,
          templateKey: template.templateKey,
          enabled: false,
          trigger: template.trigger as unknown as Prisma.InputJsonValue,
          conditions: template.conditions as unknown as Prisma.InputJsonValue,
          actions: template.actions as unknown as Prisma.InputJsonValue,
        },
        update: {},
      })
    }
    return this.list(tenantId)
  }

  async dryRun(tenantId: string, ruleId: string) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id: ruleId, tenantId } })
    if (!rule) throw new BadRequestException('Règle introuvable')
    const orders = await this.prisma.order.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
    const matches: string[] = []
    for (const order of orders) {
      const view = await this.viewOf(order)
      const ok = conditionsMatch(rule.conditions as AutomationConditions, view)
      await this.prisma.automationExecution.create({
        data: {
          ruleId: rule.id,
          tenantId,
          orderId: order.id,
          dryRun: true,
          status: ok ? 'match' : 'skip',
          detail: { amount: view.total, status: view.status },
        },
      })
      if (ok) matches.push(order.id)
    }
    return { tested: orders.length, matches }
  }

  private async runRule(
    rule: RuleRow,
    orderId: string,
    ctx: {
      depth: number
      causedByRuleId: string | null
      eventId: string | null
      dryRun: boolean
      historyId?: string
    },
  ) {
    const recent = await this.prisma.automationExecution.count({
      where: {
        ruleId: rule.id,
        dryRun: false,
        status: 'applied',
        createdAt: { gte: new Date(Date.now() - 3_600_000) },
      },
    })
    const block = automationBlocked({
      depth: ctx.depth,
      causedByRuleId: ctx.causedByRuleId,
      ruleId: rule.id,
      recentExecutions: recent,
    })
    if (block) {
      await this.log(rule, orderId, ctx, 'skipped', { reason: block })
      return
    }
    const order = await this.prisma.order.findFirst({ where: { id: orderId } })
    if (!order) return
    const view = await this.viewOf(order)
    if (!conditionsMatch(rule.conditions as AutomationConditions, view)) {
      await this.log(rule, order.id, ctx, 'skipped', { reason: 'conditions' })
      return
    }
    const notes: string[] = []
    for (const action of rule.actions as AutomationAction[]) {
      notes.push(await this.applyAction(order, action, ctx.depth + 1, rule.id))
    }
    await this.log(rule, order.id, ctx, 'applied', { notes, historyId: ctx.historyId ?? null })
  }

  private async applyAction(
    order: {
      id: string
      tenantId: string
      status: OrderStatus
      stageId: string | null
      tags: string[]
    },
    action: AutomationAction,
    depth: number,
    ruleId: string,
  ): Promise<string> {
    if (action.type === 'move_stage') {
      const stage = action.stageId
        ? await this.prisma.orderStage.findFirst({
            where: { id: action.stageId, tenantId: order.tenantId, enabled: true },
          })
        : await this.prisma.orderStage.findFirst({
            where: { tenantId: order.tenantId, name: action.stageName, enabled: true },
          })
      if (!stage || stage.globalStatus !== order.status) return 'move_stage:invalid'
      await this.prisma.order.update({ where: { id: order.id }, data: { stageId: stage.id } })
      await appendOrderEvents(this.prisma, [
        {
          type: 'order.stage_changed',
          tenantId: order.tenantId,
          orderId: order.id,
          fromStatus: order.status,
          toStatus: order.status,
          fromStageId: order.stageId,
          toStageId: stage.id,
          actor: { kind: 'system', userId: null },
          source: 'automation',
          snapshot: { amount: null, governorate: null, sourceStore: null, productIds: [] },
          extra: { automationDepth: depth, causedByRuleId: ruleId },
        },
      ])
      return `move_stage:${stage.id}`
    }
    if (action.type === 'transition') {
      if (!transitionAllowed(order.status, action.status, 'system', false) || !this.transitions) {
        return 'transition:invalid'
      }
      await this.transitions.transition(order.id, action.status, {
        tenantId: order.tenantId,
        source: 'system',
        reason: action.reason ?? 'automation',
        automationDepth: depth,
        causedByRuleId: ruleId,
      })
      return `transition:${action.status}`
    }
    if (action.type === 'assign_team') {
      const team = action.teamId
        ? await this.prisma.workTeam.findFirst({ where: { id: action.teamId, tenantId: order.tenantId } })
        : await this.prisma.workTeam.findFirst({
            where: { tenantId: order.tenantId, name: action.teamName ?? '' },
          })
      if (!team) return 'assign_team:missing'
      await this.prisma.order.update({ where: { id: order.id }, data: { assignedTeamId: team.id } })
      return `assign_team:${team.id}`
    }
    if (action.type === 'assign_user') {
      await this.prisma.order.update({ where: { id: order.id }, data: { assignedUserId: action.userId } })
      return `assign_user:${action.userId}`
    }
    if (action.type === 'add_tag' || action.type === 'remove_tag') {
      const tags =
        action.type === 'add_tag'
          ? Array.from(new Set([...order.tags, action.tag]))
          : order.tags.filter((tag) => tag !== action.tag)
      await this.prisma.order.update({ where: { id: order.id }, data: { tags } })
      order.tags = tags
      return `${action.type}:${action.tag}`
    }
    if (action.type === 'schedule_callback') {
      const at = new Date(Date.now() + action.hours * 3_600_000)
      await this.prisma.order.update({ where: { id: order.id }, data: { callbackAt: at } })
      return `callback:${at.toISOString()}`
    }
    const members = action.teamName
      ? await this.prisma.workTeamMember.findMany({
          where: { team: { tenantId: order.tenantId, name: action.teamName } },
          select: { userId: true },
        })
      : []
    const userIds = members.map((m) => m.userId)
    const targets = userIds.length
      ? userIds
      : (
          await this.prisma.membership.findMany({
            where: {
              tenantId: order.tenantId,
              disabledAt: null,
              role: { in: ['OWNER', 'TENANT_ADMIN'] },
            },
            select: { userId: true },
          })
        ).map((m) => m.userId)
    if (targets.length) {
      await this.prisma.inAppNotification.createMany({
        data: targets.map((userId) => ({
          userId,
          audience: 'app',
          type: 'automation',
          title: action.title,
          body: action.body,
          href: `/commandes?orderId=${order.id}`,
          meta: { orderId: order.id, ruleId },
        })),
      })
    }
    return `notify:${targets.length}`
  }

  private async viewOf(order: {
    status: OrderStatus
    stageId: string | null
    source: string
    connectionId: string | null
    shippingGov: string | null
    total: Prisma.Decimal | number
    attemptCount: number
    tags: string[]
    lines: Prisma.JsonValue
    tenantId: string
    customerPhone: string
  }): Promise<AutomationOrderView> {
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    const [totalOrders, returned] = await Promise.all([
      this.prisma.order.count({ where: { tenantId: order.tenantId, customerPhone: order.customerPhone } }),
      this.prisma.order.count({
        where: { tenantId: order.tenantId, customerPhone: order.customerPhone, status: 'RETURNED' },
      }),
    ])
    return {
      status: order.status,
      stageId: order.stageId,
      source: order.source,
      connectionId: order.connectionId,
      shippingGov: order.shippingGov,
      total: Number(order.total),
      attemptCount: order.attemptCount,
      tags: order.tags ?? [],
      productIds: productIdsFromLines(lines),
      returnRate: totalOrders > 0 ? returned / totalOrders : null,
    }
  }

  private log(
    rule: RuleRow,
    orderId: string,
    ctx: { eventId: string | null; dryRun: boolean; historyId?: string },
    status: string,
    detail: Record<string, unknown>,
  ) {
    return this.prisma.automationExecution.create({
      data: {
        ruleId: rule.id,
        tenantId: rule.tenantId,
        orderId,
        eventId: ctx.eventId,
        dryRun: ctx.dryRun,
        status,
        detail: { ...detail, ...(ctx.historyId ? { historyId: ctx.historyId } : {}) },
      },
    })
  }
}
