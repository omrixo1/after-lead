import { describe, expect, it } from 'vitest'

import {
  PREPARE_ASSIGNED,
  PREPARE_NO_CARRIER,
  assignedWarehouseChips,
  defaultCarrierId,
  initialWarehouseChoice,
  summarizePreview,
  type PreparePreviewOrder,
} from './prepare-dialog-logic'

const warehouses = [
  { id: 'wh-tunis', name: 'Tunis' },
  { id: 'wh-sfax', name: 'Sfax' },
]

function order(partial: Partial<PreparePreviewOrder>): PreparePreviewOrder {
  return {
    orderId: 'o1',
    externalNumber: '#1',
    assignedWarehouseId: 'wh-tunis',
    assignedWarehouseName: 'Tunis',
    effectiveWarehouseId: 'wh-tunis',
    stockOk: true,
    reason: null,
    shipperRouted: false,
    ...partial,
  }
}

describe('initialWarehouseChoice', () => {
  it('un seul entrepôt actif → présélectionné', () => {
    const choice = initialWarehouseChoice([warehouses[0]!], [
      order({ assignedWarehouseId: 'wh-sfax', assignedWarehouseName: 'Sfax' }),
    ])
    expect(choice).toBe('wh-tunis')
  })

  it('entrepôts mixtes → « assigné à chaque commande » par défaut', () => {
    const choice = initialWarehouseChoice(warehouses, [
      order({ orderId: 'o1', assignedWarehouseId: 'wh-tunis' }),
      order({ orderId: 'o2', assignedWarehouseId: 'wh-sfax', assignedWarehouseName: 'Sfax' }),
    ])
    expect(choice).toBe(PREPARE_ASSIGNED)
  })

  it('même entrepôt assigné partout → présélectionné', () => {
    const choice = initialWarehouseChoice(warehouses, [
      order({ orderId: 'o1' }),
      order({ orderId: 'o2' }),
    ])
    expect(choice).toBe('wh-tunis')
  })

  it('les commandes Shipper ne comptent pas dans la répartition', () => {
    const choice = initialWarehouseChoice(warehouses, [
      order({ orderId: 'o1' }),
      order({
        orderId: 'o2',
        assignedWarehouseId: 'wh-sfax',
        assignedWarehouseName: 'Sfax',
        shipperRouted: true,
      }),
    ])
    expect(choice).toBe('wh-tunis')
  })
})

describe('defaultCarrierId', () => {
  const accounts = [
    { id: 'acc-global', warehouseId: null, isDefault: true },
    { id: 'acc-sfax', warehouseId: 'wh-sfax', isDefault: false },
    { id: 'acc-sfax-default', warehouseId: 'wh-sfax', isDefault: true },
  ]

  it('défaut de l’entrepôt effectif prioritaire', () => {
    expect(
      defaultCarrierId({ accounts, settingsDefaultId: 'acc-global', warehouseId: 'wh-sfax' }),
    ).toBe('acc-sfax-default')
  })

  it('compte de l’entrepôt sans défaut → premier du même entrepôt', () => {
    expect(
      defaultCarrierId({
        accounts: [{ id: 'acc-sfax', warehouseId: 'wh-sfax', isDefault: false }],
        settingsDefaultId: null,
        warehouseId: 'wh-sfax',
      }),
    ).toBe('acc-sfax')
  })

  it('sinon défaut des réglages, jamais vide', () => {
    expect(
      defaultCarrierId({ accounts, settingsDefaultId: 'acc-global', warehouseId: null }),
    ).toBe('acc-global')
  })

  it('aucun compte → « Sans transporteur »', () => {
    expect(defaultCarrierId({ accounts: [], settingsDefaultId: null })).toBe(PREPARE_NO_CARRIER)
  })
})

describe('assignedWarehouseChips / summarizePreview', () => {
  const preview = [
    order({ orderId: 'o1' }),
    order({ orderId: 'o2' }),
    order({ orderId: 'o3' }),
    order({
      orderId: 'o4',
      assignedWarehouseId: 'wh-sfax',
      assignedWarehouseName: 'Sfax',
      stockOk: false,
      reason: 'Stock insuffisant',
    }),
    order({
      orderId: 'o5',
      assignedWarehouseId: 'wh-sfax',
      assignedWarehouseName: 'Sfax',
      stockOk: false,
      reason: 'Stock insuffisant',
    }),
    order({ orderId: 'o6', shipperRouted: true }),
  ]

  it('chips « 3 · Tunis, 2 · Sfax »', () => {
    expect(assignedWarehouseChips(preview)).toEqual([
      { warehouseId: 'wh-tunis', name: 'Tunis', count: 3 },
      { warehouseId: 'wh-sfax', name: 'Sfax', count: 2 },
    ])
  })

  it('résumé prêtes / sans stock / Shipper exclues', () => {
    expect(summarizePreview(preview)).toEqual({
      ready: 3,
      noStock: 2,
      shipperExcluded: 1,
      total: 6,
    })
  })
})
