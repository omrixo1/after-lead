import { describe, expect, it } from 'vitest'

import {
  PREPARE_ASSIGNED,
  PREPARE_NO_CARRIER,
  aggregatePrepareShortages,
  assignedWarehouseChips,
  defaultCarrierId,
  groupPrepareFailures,
  initialWarehouseChoice,
  isCompanyPrepareFailure,
  isReconnectPrepareFailure,
  missingGovernorateRefs,
  readPreparePrintPrefs,
  writePreparePrintPrefs,
  prepareWarehouseOptions,
  previewMatchesWarehouse,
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

describe('previewMatchesWarehouse', () => {
  it('toutes assignées et vérifiées sur l’entrepôt → pas de 2e pré-contrôle', () => {
    expect(
      previewMatchesWarehouse(
        [order({}), order({ orderId: 'o2' }), order({ orderId: 'o3', shipperRouted: true, assignedWarehouseId: null })],
        'wh-tunis',
      ),
    ).toBe(true)
  })

  it('une commande ailleurs ou sans entrepôt → 2e pré-contrôle nécessaire', () => {
    expect(
      previewMatchesWarehouse(
        [order({}), order({ orderId: 'o2', assignedWarehouseId: 'wh-sfax', effectiveWarehouseId: 'wh-sfax' })],
        'wh-tunis',
      ),
    ).toBe(false)
    expect(
      previewMatchesWarehouse(
        [order({ assignedWarehouseId: null, effectiveWarehouseId: 'wh-tunis' })],
        'wh-tunis',
      ),
    ).toBe(false)
  })
})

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
    order({ orderId: 'o6', shipperRouted: true, fulfillmentProvider: 'shipper' }),
  ]

  it('chips « 3 · Tunis, 2 · Sfax »', () => {
    expect(assignedWarehouseChips(preview)).toEqual([
      { warehouseId: 'wh-tunis', name: 'Tunis', count: 3 },
      { warehouseId: 'wh-sfax', name: 'Sfax', count: 2 },
    ])
  })

  it('résumé prêtes / sans stock / envoyées au fulfillment', () => {
    expect(summarizePreview(preview)).toEqual({
      ready: 3,
      noStock: 2,
      providerRouted: [{ provider: 'shipper', count: 1 }],
      total: 6,
    })
  })
})

describe('aggregatePrepareShortages', () => {
  it('agrège les manques des commandes bloquées', () => {
    const rows = aggregatePrepareShortages([
      {
        orderId: 'a',
        externalNumber: '#1',
        assignedWarehouseId: 'w1',
        assignedWarehouseName: 'Principal',
        effectiveWarehouseId: 'w1',
        stockOk: false,
        reason: 'manque',
        shipperRouted: false,
        shortages: [
          { variantId: 'v1', title: 'A', sku: null, need: 3, available: 1 },
          { variantId: 'v2', title: 'B', sku: 'B', need: 1, available: 0 },
        ],
      },
      {
        orderId: 'b',
        externalNumber: '#2',
        assignedWarehouseId: 'w1',
        assignedWarehouseName: 'Principal',
        effectiveWarehouseId: 'w1',
        stockOk: false,
        reason: 'manque',
        shipperRouted: false,
        shortages: [{ variantId: 'v1', title: 'A', sku: null, need: 2, available: 0 }],
      },
      {
        orderId: 'c',
        externalNumber: '#3',
        assignedWarehouseId: 'w1',
        assignedWarehouseName: 'Principal',
        effectiveWarehouseId: 'w1',
        stockOk: true,
        reason: null,
        shipperRouted: false,
        shortages: [],
      },
    ])
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ variantId: 'v1', qty: 4 }),
        expect.objectContaining({ variantId: 'v2', qty: 1 }),
      ]),
    )
  })
})

describe('groupPrepareFailures', () => {
  it('groups identical failure reasons', () => {
    const groups = groupPrepareFailures([
      {
        orderId: 'a',
        externalNumber: '#1028',
        reason:
          'Complétez les infos Entreprise (Nom commercial, Téléphone, Adresse) dans Réglages → Entreprise',
      },
      {
        orderId: 'b',
        externalNumber: '#1025',
        reason:
          'Complétez les infos Entreprise (Nom commercial, Téléphone, Adresse) dans Réglages → Entreprise',
      },
      { orderId: 'c', externalNumber: '#1', reason: 'Stock insuffisant' },
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0]?.count).toBe(2)
    expect(groups[0]?.samples).toEqual(['#1028', '#1025'])
    expect(isCompanyPrepareFailure(groups[0]!.reason)).toBe(true)
  })
})

describe('isReconnectPrepareFailure', () => {
  it('detects the reconnect code text and the legacy raw AES-GCM error', () => {
    expect(isReconnectPrepareFailure('Connexion boutique à reconnecter : identifiants illisibles')).toBe(true)
    expect(isReconnectPrepareFailure('Unsupported state or unable to authenticate data')).toBe(true)
    expect(isReconnectPrepareFailure('Stock insuffisant')).toBe(false)
    expect(isReconnectPrepareFailure(null)).toBe(false)
  })
})

describe('prepareWarehouseOptions', () => {
  const wh = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    active: true,
    archivedAt: null as string | null,
    ...extra,
  })

  it('never offers a provider-managed warehouse (fulfillment mode)', () => {
    const rows = [
      wh('tunis'),
      wh('shipper', { kind: 'EXTERNAL_FULFILLMENT', providerManaged: true }),
      wh('legacy-external', { kind: 'EXTERNAL_FULFILLMENT' }),
      wh('off', { active: false }),
      wh('old', { archivedAt: '2026-01-01' }),
    ]
    expect(prepareWarehouseOptions(rows).map((w) => w.id)).toEqual(['tunis'])
  })
})

describe('missingGovernorateRefs', () => {
  it('lists order refs without a governorate', () => {
    expect(
      missingGovernorateRefs([
        order({ orderId: 'a', externalNumber: '#1027', missingGovernorate: true }),
        order({ orderId: 'b', externalNumber: '1028' }),
        order({ orderId: 'cmw-xyz123', externalNumber: null, missingGovernorate: true }),
      ]),
    ).toEqual(['#1027', 'xyz123'])
  })
})

describe('prepare print prefs', () => {
  function memoryStorage() {
    const map = new Map<string, string>()
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) }
  }

  it('defaults to both on and remembers the choice per user', () => {
    const storage = memoryStorage()
    expect(readPreparePrintPrefs('u1', storage)).toEqual({ printLabels: true, printPicking: true })
    writePreparePrintPrefs('u1', { printLabels: false, printPicking: true }, storage)
    expect(readPreparePrintPrefs('u1', storage)).toEqual({ printLabels: false, printPicking: true })
    expect(readPreparePrintPrefs('u2', storage)).toEqual({ printLabels: true, printPicking: true })
  })
})
