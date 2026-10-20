import { readFileSync } from 'fs'
import { join } from 'path'

import { OrderStatus } from '@prisma/client'

import {
  canMoveToGlobalStatus,
  disableStageBlock,
  resolveStageAssignment,
  seedOrderStages,
  stageVisibleToTeams,
  suggestStagesFromPrompt,
} from './order-stages'
import { OrderWorkflowService } from './order-workflow.service'

describe('order workflow', () => {
  const pending = { id: 'p', globalStatus: OrderStatus.PENDING, isDefault: true, enabled: true }
  const hesitant = { id: 'h', globalStatus: OrderStatus.POSTPONED, isDefault: false, enabled: true }
  const postponed = { id: 'r', globalStatus: OrderStatus.POSTPONED, isDefault: true, enabled: true }

  it('seed migration backfills stageId from the default stage of the order status', () => {
    const sql = readFileSync(
      join(__dirname, '../../prisma/migrations/20261019220000_order_workflow/migration.sql'),
      'utf8',
    )
    expect(sql).toContain('INSERT INTO "OrderStage"')
    expect(sql).toContain('UPDATE "Order" o')
    expect(sql).toContain('s."isDefault" = true')
    expect(sql).toContain("'En attente'")
    // La migration d’origine seedait au pluriel ; la migration de renommage
    // 20261020130000 repasse les étapes par défaut au singulier.
    expect(sql).toContain("'Confirmées'")
    const rename = readFileSync(
      join(__dirname, '../../prisma/migrations/20261020130000_stage_names_singular/migration.sql'),
      'utf8',
    )
    expect(rename).toContain(`SET name = 'Confirmée'`)
    expect(rename).toContain(`"globalStatus" = 'CONFIRMED'`)
  })

  it('does not seed twice', async () => {
    const createMany = jest.fn()
    const db = {
      orderStage: { count: jest.fn().mockResolvedValue(16), createMany },
    }
    await seedOrderStages(db as never, 'tenant')
    expect(createMany).not.toHaveBeenCalled()
  })

  it('system events land on the default stage of the new global status', () => {
    expect(resolveStageAssignment([pending, postponed, hesitant], OrderStatus.POSTPONED, null)).toBe('r')
  })

  it('keeps a preferred stage only when it belongs to the applied status', () => {
    expect(resolveStageAssignment([pending, postponed, hesitant], OrderStatus.POSTPONED, 'h')).toBe('h')
    expect(resolveStageAssignment([pending, postponed, hesitant], OrderStatus.PENDING, 'h')).toBe('p')
  })

  it('same-global moves are free and fulfillment targets are not manual', () => {
    expect(canMoveToGlobalStatus(OrderStatus.POSTPONED, OrderStatus.POSTPONED)).toBe(true)
    expect(canMoveToGlobalStatus(OrderStatus.CONFIRMED, OrderStatus.PACKING)).toBe(false)
    expect(canMoveToGlobalStatus(OrderStatus.PENDING, OrderStatus.CANCELLED)).toBe(true)
  })

  it('disabling the last enabled stage or a stage with orders is blocked', () => {
    expect(disableStageBlock({ enabledPeers: 0, orderCount: 0 })).toBe('last_enabled')
    expect(disableStageBlock({ enabledPeers: 1, orderCount: 3 })).toBe('needs_reassign')
    expect(disableStageBlock({ enabledPeers: 1, orderCount: 3, reassignToStageId: 'other' })).toBe('ok')
  })

  it('filters stages by team unless the actor is owner or admin', () => {
    const restricted = { allTeams: false, teamIds: ['prep'] }
    expect(stageVisibleToTeams(restricted, { role: 'AGENT', teamIds: ['confirm'] })).toBe(false)
    expect(stageVisibleToTeams(restricted, { role: 'AGENT', teamIds: ['prep'] })).toBe(true)
    expect(stageVisibleToTeams(restricted, { role: 'OWNER', teamIds: [] })).toBe(true)
    expect(stageVisibleToTeams({ allTeams: true, teamIds: [] }, { role: 'AGENT', teamIds: [] })).toBe(true)
  })

  it('AI proposal never writes stages', async () => {
    const create = jest.fn()
    const update = jest.fn()
    const prisma = {
      orderStage: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'p', name: 'En attente', globalStatus: OrderStatus.PENDING, enabled: true },
        ]),
        create,
        update,
        createMany: jest.fn(),
        count: jest.fn(),
      },
    }
    const service = new OrderWorkflowService(
      prisma as never,
      { transition: jest.fn() } as never,
      { get: () => '' } as never,
    )
    const result = await service.propose('t1', 'beaucoup de clients injoignables et en rupture de stock')
    expect(result.saved).toBe(false)
    expect(result.diff.added).toEqual(expect.arrayContaining(['Clients injoignables', 'En attente de stock']))
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})
