import { readFileSync } from 'fs'
import { join } from 'path'

import { OrderStatus } from '@prisma/client'

import {
  canMoveToGlobalStatus,
  disableStageBlock,
  MERCHANT_DEFAULT_STATUSES,
  resolveStageAssignment,
  seedOrderStages,
} from './order-stages'

describe('order workflow', () => {
  const pending = { id: 'p', globalStatus: OrderStatus.PENDING, enabled: true, position: 10, hidden: false, isDefault: true }
  const hesitant = { id: 'h', globalStatus: OrderStatus.POSTPONED, enabled: true, position: 30, hidden: false, isDefault: false }
  const postponed = { id: 'r', globalStatus: OrderStatus.POSTPONED, enabled: true, position: 20, hidden: false, isDefault: true }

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
    // A fully seeded tenant: one hidden fallback per status, a visible default per merchant status,
    // and the PARCEL_ONLY « À étiqueter » twin of CONFIRMED.
    const rows = [
      ...Object.values(OrderStatus).map((globalStatus) => ({
        globalStatus,
        hidden: true,
        isDefault: false,
        modeScope: null,
        position: 9000,
      })),
      ...MERCHANT_DEFAULT_STATUSES.map((globalStatus) => ({
        globalStatus,
        hidden: false,
        isDefault: true,
        modeScope: globalStatus === OrderStatus.CONFIRMED ? 'SHELF' : null,
        position: 10,
      })),
      { globalStatus: OrderStatus.CONFIRMED, hidden: false, isDefault: false, modeScope: 'PARCEL_ONLY', position: 20 },
    ]
    const db = {
      orderStage: {
        count: jest.fn().mockResolvedValue(rows.length),
        createMany,
        updateMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue(rows),
      },
    }
    await seedOrderStages(db as never, 'tenant')
    expect(createMany).not.toHaveBeenCalled()
    expect(db.orderStage.updateMany).not.toHaveBeenCalled()
  })

  it('assigns the stage of the current reservation mode to CONFIRMED orders', () => {
    const shelf = { id: 'shelf', globalStatus: OrderStatus.CONFIRMED, enabled: true, position: 10, hidden: false, isDefault: true, modeScope: 'SHELF' }
    const toLabel = { id: 'label', globalStatus: OrderStatus.CONFIRMED, enabled: true, position: 20, hidden: false, isDefault: false, modeScope: 'PARCEL_ONLY' }
    // Default flag decides when the mode is unknown; a stage of the other mode is never picked when it is known.
    expect(resolveStageAssignment([shelf, toLabel], OrderStatus.CONFIRMED, null)).toBe('shelf')
    expect(resolveStageAssignment([shelf, toLabel], OrderStatus.CONFIRMED, 'shelf', 'PARCEL_ONLY')).toBe('label')
    expect(resolveStageAssignment([shelf, toLabel], OrderStatus.CONFIRMED, 'label', 'SHELF')).toBe('shelf')
    expect(resolveStageAssignment([shelf, toLabel], OrderStatus.CONFIRMED, 'label', 'PARCEL_ONLY')).toBe('label')
  })

  it('system events land on the merchant default stage of the new global status', () => {
    expect(resolveStageAssignment([pending, postponed, hesitant], OrderStatus.POSTPONED, null)).toBe('r')
  })

  it('falls back to the hidden system stage when no merchant default exists', () => {
    const fallback = { id: 'f', globalStatus: OrderStatus.POSTPONED, enabled: true, position: 5, hidden: true, isDefault: false }
    const noDefault = { ...hesitant, isDefault: false }
    expect(resolveStageAssignment([noDefault, fallback], OrderStatus.POSTPONED, null)).toBe('f')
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

})
