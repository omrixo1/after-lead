import { IntigoClient, type IntigoFetch, type IntigoFetchResponse } from './intigo-client'
import { IntigoService, normalizePickupStreet, translateBatchError } from './intigo.service'
import { IntigoActionsService, parseRelanceFee } from './intigo-actions.service'
import { mapIntigoStatus } from './intigo-status-map'
import { intigoHttpError, normalizeTnPhone8, pickupAddressRows, unwrapPickupAddress } from './intigo.types'
import { parseIntigoSettings } from './intigo-settings'

/**
 * Tests Intigo sur fixtures enregistrées — aucun appel réseau.
 * Les formes JSON reproduisent les réponses de l’API v3.
 */

function jsonResponse(status: number, body: unknown): IntigoFetchResponse {
  return { status, body, text: JSON.stringify(body), headers: {} }
}

function fetchReturning(handler: (url: string, method: string) => IntigoFetchResponse) {
  const calls: Array<{ method: string; url: string; body?: string }> = []
  const impl: IntigoFetch = async (input) => {
    calls.push(input)
    return handler(input.url, input.method)
  }
  return { impl, calls }
}

function cryptoStub() {
  return {
    encryptJson: (value: unknown) => `enc:${JSON.stringify(value)}`,
    decryptJson: (value: string) => JSON.parse(value.replace(/^enc:/, '')),
    encryptUtf8: (value: string) => `enc:${value}`,
    decryptUtf8: (value: string) => value.replace(/^enc:/, ''),
  }
}

const ACCOUNT = {
  id: 'acc-1',
  tenantId: 't1',
  carrierKey: 'intigo',
  name: 'Intigo',
  credentialsEnc: 'enc:{"apiKey":"test-key"}',
  settingsJson: { pickupByWarehouse: { 'wh-1': 3 } },
  isDefault: true,
  active: true,
  warehouseId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

function orderRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ord-1',
    tenantId: 't1',
    externalNumber: '#1042',
    customerName: 'Amine Ben Salah',
    customerPhone: '+216 98 123 456',
    customerPhone2: null,
    customerEmail: null,
    shippingAddress: '12 rue des Jasmins',
    shippingCity: 'La Marsa',
    shippingGov: 'Tunis',
    deliveryNote: 'Appeler avant de passer',
    internalNote: 'SECRET_INTERNAL_NOTE',
    packageOpen: true,
    total: 129.5,
    shippingFee: 7,
    isCod: true,
    lines: [{ title: 'Robe été', quantity: 2 }],
    warehouseId: 'wh-1',
    connectionId: null,
    exchangeOfOrderId: null,
    shipmentLastError: null,
    trackingNumber: null,
    ...overrides,
  }
}

function prismaStub(orders: Array<Record<string, unknown>> = []) {
  const events: Array<Record<string, unknown>> = []
  const audits: Array<Record<string, unknown>> = []
  const updates: Array<Record<string, unknown>> = []
  const prisma = {
    carrierAccount: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === ACCOUNT.id ? ACCOUNT : null,
      findFirst: async () => ACCOUNT,
      findMany: async () => [ACCOUNT],
      update: async () => ACCOUNT,
    },
    order: {
      findMany: async () => orders,
      findFirst: async (_args?: { where?: { id?: string } }) => orders[0] ?? null,
      findUnique: async () => orders[0] ?? null,
      update: async (args: Record<string, unknown>) => {
        updates.push(args)
        return orders[0] ?? {}
      },
    },
    appConnection: { findUnique: async () => null },
    shipmentEvent: {
      create: async (args: { data: Record<string, unknown> }) => {
        events.push(args.data)
        return args.data
      },
      findFirst: async () => null,
    },
    warehouse: {
      findMany: async () => [{ id: 'wh-1', name: 'Principal' }],
    },
    auditLog: {
      create: async (args: { data: Record<string, unknown> }) => {
        audits.push(args.data)
        return args.data
      },
    },
  }
  return { prisma, events, audits, updates }
}

function costsStub() {
  return {
    applyEstimateFromTariff: jest.fn(async () => undefined),
    applyApiDeliveryFee: jest.fn(async () => undefined),
    recordRelanceFee: jest.fn(async () => undefined),
    isFinalStatus: (s: string) =>
      s === 'DELIVERED' || s === 'RETURNED' || s === 'CANCELLED',
  }
}

function tariffsStub() {
  return {
    ensureTariff: jest.fn(async () => ({})),
    getOrCreateView: jest.fn(async () => ({
      current: { relanceFreeCount: 2 },
    })),
    publishVersion: jest.fn(async () => ({})),
  }
}

function service(prisma: object, transitions = { transition: jest.fn(async () => ({})) }) {
  return new IntigoService(
    prisma as never,
    cryptoStub() as never,
    transitions as never,
    { resolveStageId: jest.fn(async () => null) } as never,
    costsStub() as never,
    tariffsStub() as never,
  )
}

describe('Intigo mapping statuts', () => {
  it('codes documentés', () => {
    expect(mapIntigoStatus(1000)).toMatchObject({ status: 'AT_FULFILLMENT', known: true })
    expect(mapIntigoStatus(1100)).toMatchObject({ status: 'CANCELLED', known: true })
    expect(mapIntigoStatus(2001)).toMatchObject({ status: 'DELIVERY_FAILED', known: true })
    expect(mapIntigoStatus(2004)).toMatchObject({ status: 'SHIPPED', known: true })
    expect(mapIntigoStatus(2100)).toMatchObject({ status: 'SHIPPED', known: true, label: 'En vérification' })
    expect(mapIntigoStatus(6000)).toMatchObject({ status: 'RETURN_IN_TRANSIT', known: true })
    expect(mapIntigoStatus(99)).toMatchObject({ status: 'SHIPPED', known: true })
  })

  it('plages', () => {
    expect(mapIntigoStatus(2500).status).toBe('SHIPPED')
    expect(mapIntigoStatus(3200).status).toBe('SHIPPED')
    expect(mapIntigoStatus(4300).status).toBe('OUT_FOR_DELIVERY')
    expect(mapIntigoStatus(5100).status).toBe('DELIVERED')
  })

  it('inconnu → status null et known=false', () => {
    expect(mapIntigoStatus(8888)).toEqual({ status: null, known: false, label: null })
    expect(mapIntigoStatus(null)).toEqual({ status: null, known: false, label: null })
  })
})

describe('Intigo téléphone', () => {
  it('normalise vers 8 chiffres', () => {
    expect(normalizeTnPhone8('+216 98 123 456')).toBe('98123456')
    expect(normalizeTnPhone8('0021671234567')).toBe('71234567')
    expect(normalizeTnPhone8('98 123 456')).toBe('98123456')
    expect(normalizeTnPhone8('')).toBe('')
  })
})

describe('Intigo HTTP errors (coded FR/EN/AR)', () => {
  it('maps 401 / 429 / 5xx to message codes', () => {
    expect(intigoHttpError(401, null).messageCode).toBe('shipping.intigoKeyRejected')
    expect(intigoHttpError(402, null).messageCode).toBe('shipping.intigoInsufficientBalance')
    expect(intigoHttpError(402, { detail: { fee: 5 } }).messageCode).toBe('shipping.intigoRelanceFeeRequired')
    expect(intigoHttpError(429, null).messageCode).toBe('shipping.intigoRateLimited')
    expect(intigoHttpError(503, null).messageCode).toBe('shipping.intigoUnavailable')
    expect(intigoHttpError(418, null).messageCode).toBe('shipping.intigoGenericError')
    expect(intigoHttpError(404, { detail: 'Ville non trouvée' }).messageCode).toBe('shipping.intigoCityNotFound')
    expect(intigoHttpError(404, { detail: 'Délégation non trouvée' }).messageCode).toBe(
      'shipping.intigoDistrictNotFound',
    )
    expect(intigoHttpError(409, { detail: 'Parcel status changed' }).messageCode).toBe(
      'shipping.intigoStatusConflict',
    )
    expect(intigoHttpError(402, null).message).toMatch(/prépayés|prix 0|solde/i)
  })
})

describe('Intigo construction de colis', () => {
  it('buildParcelItem : champs by-name + source + cid', () => {
    const svc = service(prismaStub().prisma)
    const item = svc.buildParcelItem(orderRow() as never, svc.settingsOf(ACCOUNT as never), {
      platform: 'afterlead',
      version: '0.1.0',
      shop_url: 'boutique.tn',
    })
    expect(item).toMatchObject({
      recipient_name: 'Amine Ben Salah',
      phone1: '98123456',
      destination_address: '12 rue des Jasmins',
      city_name: 'Tunis',
      district_name: 'La Marsa',
      price: 129.5,
      can_open: true,
      pickup_index: 3,
      cid: 'AL-ord-1',
      source: { platform: 'afterlead', shop_url: 'boutique.tn' },
    })
    expect(item.is_exchange).toBeUndefined()
    expect(
      svc.buildParcelItem(orderRow({ shippingAddress: '' }) as never, svc.settingsOf(ACCOUNT as never), {
        platform: 'afterlead',
        version: '0.1.0',
        shop_url: 'boutique.tn',
      }).destination_address,
    ).toBe('La Marsa, Tunis')
    expect(item.description).toContain('Robe été')
    expect(item.description).toContain('#1042')
    expect(item.additional_info).toContain('#1042')
    expect(item.additional_info).toContain('Appeler avant de passer')
    expect(JSON.stringify(item)).not.toContain('SECRET_INTERNAL_NOTE')
    expect(item.additional_info!.length).toBeLessThanOrEqual(500)
    expect(item.cid!.length).toBeLessThanOrEqual(50)
  })

  it('refuse les commandes sans gouvernorat ni ville (Bloquée, pas d’appel réseau)', async () => {
    const bad = orderRow({ shippingGov: '', shippingCity: '' })
    const { impl, calls } = fetchReturning(() => {
      throw new Error('no network expected')
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [bad] as never,
      fetchImpl: impl,
    })
    expect(calls).toHaveLength(0)
    expect(outcomes.get('ord-1')).toMatchObject({
      ok: false,
      messageCode: 'shipping.intigoMissingGovernorate',
    })
    expect((outcomes.get('ord-1') as { error: string }).error).toMatch(/gouvernorat|ville|governorate|city/i)
  })

  it('buildParcelItem : COD = order total, free shipping (fee 0) never gets the default fee', () => {
    const svc = service(prismaStub().prisma)
    const item = svc.buildParcelItem(
      orderRow({
        total: 749.95,
        shippingFee: 0,
        lines: [{ title: 'Snowboard', quantity: 1 }],
      }) as never,
      svc.settingsOf(ACCOUNT as never),
      { platform: 'afterlead', version: '0.1.0', shop_url: 'boutique.tn' },
    )
    expect(item.price).toBe(749.95)
  })

  it('buildParcelItem : pack/bundle name expands components in description', () => {
    const svc = service(prismaStub().prisma)
    const item = svc.buildParcelItem(
      orderRow({
        lines: [
          {
            title: 'Pack Été',
            quantity: 1,
            isBundle: true,
            bundleComponents: [
              { qty: 1, title: 'Robe' },
              { qty: 2, title: 'Ceinture' },
            ],
          },
        ],
      }) as never,
      svc.settingsOf(ACCOUNT as never),
      { platform: 'afterlead', version: '0.1.0', shop_url: 'boutique.tn' },
    )
    expect(item.description).toContain('Pack Été')
    expect(item.description).toContain('1× Robe')
    expect(item.description).toContain('2× Ceinture')
  })

  it('erreurs batch traduites en français', () => {
    expect(translateBatchError('invalid phone number')).toMatch(/téléphone/i)
    expect(translateBatchError('city not found')).toMatch(/gouvernorat/i)
    expect(translateBatchError('')).toMatch(/refusée/i)
  })
})

describe('Intigo batch — échecs partiels', () => {
  it('un succès + un échec : outcomes par commande, fallback conservé', async () => {
    const ok = orderRow()
    const ko = orderRow({ id: 'ord-2', externalNumber: '#1043', customerPhone: '123' })
    const { impl, calls } = fetchReturning((url) => {
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      if (url.includes('/parcels/batch-by-name')) {
        return jsonResponse(201, {
          success: true,
          total: 2,
          created: 1,
          failed: 1,
          results: [
            { index: 0, success: true, nid: 'NID-100', error: null, district_name: 'La Marsa', district_fallback: 'address' },
            { index: 1, success: false, nid: null, error: 'invalid phone number', district_name: '', district_fallback: null },
          ],
        })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [ok, ko] as never,
      fetchImpl: impl,
    })
    expect(calls.filter((c) => c.url.includes('batch-by-name'))).toHaveLength(1)
    expect(outcomes.get('ord-1')).toEqual({ ok: true, trackingNumber: 'NID-100', districtFallback: 'address' })
    expect(outcomes.get('ord-2')).toMatchObject({ ok: false })
    expect((outcomes.get('ord-2') as { error: string }).error).toMatch(/téléphone/i)
  })
})

describe('Intigo plafond COD', () => {
  it('COD > 1000 TND bloqué sans appel réseau, sauf réglage autorisé', async () => {
    const expensive = orderRow({ total: 1500 })
    const { impl, calls } = fetchReturning(() =>
      jsonResponse(201, {
        success: true,
        total: 1,
        created: 1,
        failed: 0,
        results: [{ index: 0, success: true, nid: 'NID-9', error: null, district_fallback: null }],
      }),
    )
    const svc = service(prismaStub().prisma)
    const blocked = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [expensive] as never,
      fetchImpl: impl,
    })
    expect(calls).toHaveLength(0)
    expect(blocked.get('ord-1')).toMatchObject({ ok: false })
    expect((blocked.get('ord-1') as { error: string }).error).toMatch(/COD élevé autorisé/)

    const allowedAccount = {
      ...ACCOUNT,
      settingsJson: { allowHighCod: true, pickupByWarehouse: { 'wh-1': 3 } },
    }
    const { impl: implAllowed, calls: callsAllowed } = fetchReturning((url) => {
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      return jsonResponse(201, {
        success: true,
        total: 1,
        created: 1,
        failed: 0,
        results: [{ index: 0, success: true, nid: 'NID-9', error: null, district_fallback: null }],
      })
    })
    const allowed = await svc.createParcelsForOrders({
      account: allowedAccount as never,
      orders: [expensive] as never,
      fetchImpl: implAllowed,
    })
    expect(callsAllowed.some((c) => c.url.includes('batch-by-name'))).toBe(true)
    expect(allowed.get('ord-1')).toMatchObject({ ok: true, trackingNumber: 'NID-9' })
  })
})

describe('Intigo idempotence par cid', () => {
  it('lookup by cid before every create (Shipper S0) — adopts nid without recreating', async () => {
    const first = orderRow()
    const { impl, calls } = fetchReturning((url) => {
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-777', cid: 'AL-ord-1', amount: 129.5, status: 1000, city: 'Tunis' }],
          pagination: { page: 1, total: 1 },
        })
      }
      throw new Error(`Aucun batch attendu, reçu ${url}`)
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [first] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toEqual({ ok: true, trackingNumber: 'NID-777', districtFallback: null })
    expect(calls.some((c) => c.url.includes('batch-by-name'))).toBe(false)
    expect(calls.some((c) => c.url.includes('/parcels/?search='))).toBe(true)
  })

  it('already tracked: skips lookup and create', async () => {
    const tracked = orderRow({ trackingNumber: 'NID-EXISTING' })
    const { impl, calls } = fetchReturning(() => {
      throw new Error('no network expected')
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [tracked] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toEqual({
      ok: true,
      trackingNumber: 'NID-EXISTING',
      districtFallback: null,
    })
    expect(calls).toHaveLength(0)
  })

  it('AL… provisional is cleared and does not short-circuit create', async () => {
    const provisional = orderRow({ trackingNumber: 'AL20261209M7F15815' })
    const { prisma, updates } = prismaStub([provisional])
    const { impl, calls } = fetchReturning((url) => {
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      if (url.includes('/parcels/batch-by-name')) {
        return jsonResponse(201, {
          success: true,
          total: 1,
          created: 1,
          failed: 0,
          results: [{ index: 0, success: true, nid: 'NID-NEW', error: null, district_fallback: null }],
        })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const svc = service(prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [provisional] as never,
      fetchImpl: impl,
    })
    expect(updates.some((u) => (u as { data?: { trackingNumber?: null } }).data?.trackingNumber === null)).toBe(
      true,
    )
    expect(calls.some((c) => c.url.includes('batch-by-name'))).toBe(true)
    expect(outcomes.get('ord-1')).toEqual({ ok: true, trackingNumber: 'NID-NEW', districtFallback: null })
  })

  it('clé API refusée (401): outcome fail + credentialsStatus refused — no NID', async () => {
    const order = orderRow()
    const accountUpdates: Array<Record<string, unknown>> = []
    const stub = prismaStub([order])
    ;(stub.prisma.carrierAccount as { update: (args: Record<string, unknown>) => Promise<typeof ACCOUNT> }).update =
      async (args: Record<string, unknown>) => {
        accountUpdates.push(args)
        return ACCOUNT
      }
    const { impl } = fetchReturning((url) => {
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      return jsonResponse(401, { detail: 'Invalid API key' })
    })
    const svc = service(stub.prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [order] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toMatchObject({
      ok: false,
      messageCode: 'shipping.intigoKeyRejected',
    })
    expect((outcomes.get('ord-1') as { error: string }).error).toMatch(/clé API Intigo refusée/i)
    await svc.persistCreateOutcome('ord-1', ACCOUNT.id, outcomes.get('ord-1')!)
    expect(stub.updates[0]).toMatchObject({
      data: expect.objectContaining({
        shipmentLastError: expect.stringMatching(/clé API Intigo refusée/i),
        shipmentSyncedAt: null,
      }),
    })
    expect(accountUpdates.length).toBeGreaterThan(0)
    const settings = (accountUpdates[0] as { data: { settingsJson: { credentialsStatus: string } } }).data
      .settingsJson
    expect(settings.credentialsStatus).toBe('refused')
  })

  it('persistCreateOutcome refuses to store an AL… as an Intigo NID', async () => {
    const { prisma, updates } = prismaStub([orderRow()])
    const svc = service(prisma)
    await svc.persistCreateOutcome('ord-1', ACCOUNT.id, {
      ok: true,
      trackingNumber: 'AL20261209FAKE',
      districtFallback: null,
    })
    expect(updates[0]).toMatchObject({
      data: expect.objectContaining({
        trackingNumber: null,
        shipmentSyncedAt: null,
        shipmentLastError: expect.stringMatching(/NID|référence/i),
      }),
    })
  })

  it('timeout du batch : vérification par cid avant échec', async () => {
    const order = orderRow()
    const { impl } = fetchReturning((url) => {
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      return jsonResponse(503, { detail: 'Service unavailable' })
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [order] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toMatchObject({ ok: false })
  })

  it('never adopts rows[0] when cid does not match exactly', async () => {
    const first = orderRow()
    const { impl, calls } = fetchReturning((url) => {
      if (url.includes('/parcels/?')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-WRONG', cid: 'OTHER', amount: 10, status: 1000, city: 'Tunis' }],
          pagination: { page: 1, page_size: 100, total: 1, total_pages: 1 },
        })
      }
      if (url.includes('/parcels/batch-by-name')) {
        return jsonResponse(201, {
          success: true,
          total: 1,
          created: 1,
          failed: 0,
          results: [{ index: 0, success: true, nid: 'NID-NEW', error: null, district_fallback: null }],
        })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [first] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toEqual({ ok: true, trackingNumber: 'NID-NEW', districtFallback: null })
    expect(calls.some((c) => c.url.includes('page_size=100'))).toBe(true)
    expect(calls.some((c) => c.url.includes('batch-by-name'))).toBe(true)
  })

  it('pages search results until an exact cid match', async () => {
    const first = orderRow()
    const { impl, calls } = fetchReturning((url) => {
      if (url.includes('/parcels/?') && url.includes('page=1')) {
        return jsonResponse(200, {
          success: true,
          parcels: Array.from({ length: 100 }, (_, i) => ({
            nid: `NID-P1-${i}`,
            cid: `OTHER-${i}`,
            status: 1000,
          })),
          pagination: { page: 1, page_size: 100, total: 101, total_pages: 2 },
        })
      }
      if (url.includes('/parcels/?') && url.includes('page=2')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-PAGE2', cid: 'AL-ord-1', status: 1000 }],
          pagination: { page: 2, page_size: 100, total: 101, total_pages: 2 },
        })
      }
      throw new Error(`Aucun batch attendu, reçu ${url}`)
    })
    const svc = service(prismaStub().prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [first] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toEqual({ ok: true, trackingNumber: 'NID-PAGE2', districtFallback: null })
    expect(calls.some((c) => c.url.includes('page=2'))).toBe(true)
  })

  it('blocks create when the warehouse has no Intigo pickup mapping', async () => {
    const order = orderRow({ warehouseId: 'wh-missing' })
    const { impl } = fetchReturning((url) => {
      if (url.includes('/pickup-addresses')) {
        return jsonResponse(200, { success: true, pickup_addresses: [] })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const stub = prismaStub()
    stub.prisma.warehouse.findMany = async () => [{ id: 'wh-missing', name: 'Dépôt Sfax' }]
    const svc = service(stub.prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [order] as never,
      fetchImpl: impl,
    })
    expect(outcomes.get('ord-1')).toMatchObject({
      ok: false,
      messageCode: 'shipping.intigoPickupNotConfigured',
    })
    expect((outcomes.get('ord-1') as { error: string }).error).toContain('Dépôt Sfax')
  })
})

describe('Intigo échange via /parcels/exchange', () => {
  it('creates exchange orders with POST /v3/parcels/exchange, not batch-by-name', async () => {
    const original = orderRow({
      id: 'ord-old',
      trackingNumber: 'NID-OLD',
      status: 'DELIVERED',
    })
    const exchange = orderRow({
      id: 'ord-ex',
      exchangeOfOrderId: 'ord-old',
      externalNumber: '#2001',
    })
    const stub = prismaStub([original, exchange])
    stub.prisma.order.findFirst = async (args?: { where?: { id?: string } }) => {
      if (args?.where?.id === 'ord-old') return original
      return exchange
    }
    const bodies: unknown[] = []
    const { impl, calls } = fetchReturning((url, method) => {
      if (url.includes('/parcels/?')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total_pages: 1 } })
      }
      if (method === 'POST' && url.includes('/parcels/exchange')) {
        return jsonResponse(201, { success: true, nid: 'NID-EX' })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const origImpl = impl
    const wrapped: typeof impl = async (input) => {
      if (input.body) bodies.push(JSON.parse(input.body))
      return origImpl(input)
    }
    const svc = service(stub.prisma)
    const outcomes = await svc.createParcelsForOrders({
      account: ACCOUNT as never,
      orders: [exchange] as never,
      fetchImpl: wrapped,
    })
    expect(calls.some((c) => c.url.includes('batch-by-name'))).toBe(false)
    expect(calls.some((c) => c.url.includes('/parcels/exchange'))).toBe(true)
    expect(outcomes.get('ord-ex')).toEqual({ ok: true, trackingNumber: 'NID-EX', districtFallback: null })
    const payload = bodies.find((b) => b && typeof b === 'object' && 'old_parcel_nid' in (b as object)) as {
      old_parcel_nid: string
      pickup_index: number
      cid: string
    }
    expect(payload.old_parcel_nid).toBe('NID-OLD')
    expect(payload.pickup_index).toBe(3)
    expect(payload.cid).toBe('AL-ord-ex')
  })
})

describe('Intigo statut inconnu (polling)', () => {
  it('code 8888 : événement « Statut inconnu », aucune transition', async () => {
    const order = orderRow({
      trackingNumber: 'NID-100',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '2004',
      carrierUpdatedAt: new Date(Date.now() - 60_000),
      status: 'SHIPPED',
    })
    const { prisma, events, updates } = prismaStub([order])
    const transitions = { transition: jest.fn(async () => ({})) }
    const svc = service(prisma, transitions)
    const client = new IntigoClient('test-key', async () => jsonResponse(200, {}))
    await svc.applyPolledStatus(ACCOUNT as never, order as never, 8888, 'Code mystère', client)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ rawStatus: '8888', status: null, message: 'Statut inconnu', source: 'intigo' })
    expect(transitions.transition).not.toHaveBeenCalled()
    expect(updates).toHaveLength(1)
  })

  it('2100 stays SHIPPED and 9000 cancels', async () => {
    const order = orderRow({
      trackingNumber: 'NID-100',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '2004',
      carrierUpdatedAt: new Date(Date.now() - 60_000),
      status: 'AT_FULFILLMENT',
    })
    const { prisma } = prismaStub([order])
    const transitions = { transition: jest.fn(async () => ({})) }
    const svc = service(prisma, transitions)
    const client = new IntigoClient('test-key', async (input) => {
      if (input.url.includes('/history')) return jsonResponse(200, { history: [] })
      return jsonResponse(200, { nid: 'NID-100', delivery_attempts: 0, delivery_fee: '7' })
    })
    await svc.applyPolledStatus(ACCOUNT as never, order as never, 2100, 'Vérification', client)
    expect(transitions.transition).toHaveBeenCalledWith(
      'ord-1',
      'SHIPPED',
      expect.objectContaining({ source: 'shipping' }),
    )

    transitions.transition.mockClear()
    await svc.applyPolledStatus(ACCOUNT as never, order as never, 9000, 'Annulé', client)
    expect(transitions.transition).toHaveBeenCalledWith(
      'ord-1',
      'CANCELLED',
      expect.objectContaining({ source: 'shipping' }),
    )
  })

  it('records exchange_status without leaving DELIVERED', async () => {
    const order = orderRow({
      trackingNumber: 'NID-5000',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '5000',
      carrierUpdatedAt: new Date(Date.now() - 60_000),
      status: 'DELIVERED',
    })
    const { prisma, events } = prismaStub([order])
    const transitions = { transition: jest.fn(async () => ({})) }
    const svc = service(prisma, transitions)
    const client = new IntigoClient('test-key', async (input) => {
      if (input.url.includes('/history')) {
        return jsonResponse(200, {
          is_exchange: true,
          history: [
            {
              type: 'status_change',
              timestamp: new Date().toISOString(),
              data: { exchange_status: 6000, exchange_status_label: 'Retour en Préparation' },
            },
          ],
        })
      }
      return jsonResponse(200, {
        nid: 'NID-5000',
        status: 5000,
        is_exchange: true,
        exchange_status: 6000,
        exchange_status_label: 'Retour en Préparation',
        delivery_attempts: 1,
        delivery_fee: '7',
      })
    })
    await svc.applyPolledStatus(ACCOUNT as never, order as never, 5000, 'Livré', client)
    expect(transitions.transition).not.toHaveBeenCalled()
    expect(events.some((e) => e.rawStatus === 'exchange:6000')).toBe(true)
  })
})

describe('Intigo relance — flux 402', () => {
  it('parseRelanceFee lit les formes connues du corps 402', () => {
    expect(parseRelanceFee({ detail: { fee: 7.5 } })).toBe(7.5)
    expect(parseRelanceFee({ surcharge: '3' })).toBe(3)
    expect(parseRelanceFee({ detail: 'payant' })).toBeNull()
    expect(parseRelanceFee(null)).toBeNull()
  })

  it('402 sans accept_fee → needsFee ; avec accept_fee → relance envoyée + audit', async () => {
    const order = orderRow({
      id: 'ord-9',
      trackingNumber: 'NID-200',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '2100',
      status: 'DELIVERY_FAILED',
    })
    const { prisma, audits, events } = prismaStub([order])
    let relanceCalls = 0
    const { impl } = fetchReturning((url) => {
      if (url.includes('/relance')) {
        relanceCalls += 1
        if (relanceCalls === 1) {
          return jsonResponse(402, { detail: { fee: 5, message: 'Relance payante' } })
        }
        return jsonResponse(200, { success: true, nid: 'NID-200', message: 'Relance programmée' })
      }
      if (url.includes('/parcels/status')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-200', found: true, status: 2100, status_label: 'Vérification' }],
        })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const svc = service(prisma)
    const costs = costsStub()
    const actions = new IntigoActionsService(prisma as never, svc, costs as never)
    const actor = { userId: 'u1', email: 'owner@erp.tn' }

    const first = await actions.relance('t1', 'ord-9', false, actor, impl)
    expect(first).toMatchObject({ ok: false, needsFee: true, fee: 5 })

    const second = await actions.relance('t1', 'ord-9', true, actor, impl, 5)
    expect(second).toMatchObject({ ok: true, needsFee: false })
    expect(costs.recordRelanceFee).toHaveBeenCalledWith('ord-9', { apiFee: 5 })
    expect(audits.some((a) => a.action === 'intigo.relance')).toBe(true)
    expect(events.some((e) => e.message === 'Relance programmée')).toBe(true)
  })
})

describe('Intigo 409 — refresh then retry once', () => {
  it('retries cancel after a status conflict', async () => {
    const order = orderRow({
      id: 'ord-9',
      trackingNumber: 'NID-200',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '1000',
      status: 'AT_FULFILLMENT',
    })
    const { prisma } = prismaStub([order])
    let cancelCalls = 0
    const { impl } = fetchReturning((url) => {
      if (url.includes('/cancel')) {
        cancelCalls += 1
        if (cancelCalls === 1) return jsonResponse(409, { detail: 'Parcel status changed' })
        return jsonResponse(200, { success: true, nid: 'NID-200', message: 'Annulé' })
      }
      if (url.includes('/parcels/status')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-200', found: true, status: 1000, status_label: 'Pickup vendeur' }],
        })
      }
      if (url.includes('/history')) return jsonResponse(200, { history: [] })
      if (url.includes('/parcels/NID-200')) {
        return jsonResponse(200, { nid: 'NID-200', status: 1000, delivery_attempts: 0 })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const svc = service(prisma)
    const actions = new IntigoActionsService(prisma as never, svc, costsStub() as never)
    const res = await actions.cancel('t1', 'ord-9', { userId: 'u1' }, impl)
    expect(res).toMatchObject({ ok: true })
    expect(cancelCalls).toBe(2)
  })

  it('refuses cancel when the courier is on the way (4000)', async () => {
    const order = orderRow({
      id: 'ord-9',
      trackingNumber: 'NID-200',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '4000',
      status: 'OUT_FOR_DELIVERY',
    })
    const { prisma } = prismaStub([order])
    let cancelCalls = 0
    const { impl } = fetchReturning((url) => {
      if (url.includes('/cancel')) {
        cancelCalls += 1
        return jsonResponse(200, { success: true, nid: 'NID-200', message: 'Annulé' })
      }
      if (url.includes('/parcels/status')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-200', found: true, status: 4000, status_label: 'En livraison' }],
        })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const svc = service(prisma)
    const actions = new IntigoActionsService(prisma as never, svc, costsStub() as never)
    await expect(actions.cancel('t1', 'ord-9', { userId: 'u1' }, impl)).rejects.toMatchObject({
      response: { messageCode: 'shipping.intigoCancelBlockedRoute' },
    })
    expect(cancelCalls).toBe(0)
  })

  it('order cancel at 2xxx asks for a return, not Annulée', async () => {
    const order = orderRow({
      id: 'ord-9',
      trackingNumber: 'NID-200',
      carrierAccountId: 'acc-1',
      carrierStatusRaw: '2004',
      status: 'SHIPPED',
    })
    const { prisma } = prismaStub([order])
    const { impl } = fetchReturning((url) => {
      if (url.includes('/cancel')) {
        return jsonResponse(200, { success: true, nid: 'NID-200', message: 'Retour' })
      }
      if (url.includes('/parcels/status')) {
        return jsonResponse(200, {
          success: true,
          parcels: [{ nid: 'NID-200', found: true, status: 2004, status_label: 'Reçu en dépôt' }],
        })
      }
      if (url.includes('/history')) return jsonResponse(200, { history: [] })
      if (url.includes('/parcels/NID-200')) {
        return jsonResponse(200, { nid: 'NID-200', status: 2004, delivery_attempts: 0 })
      }
      throw new Error(`URL inattendue ${url}`)
    })
    const transitions = { transition: jest.fn(async () => ({})) }
    const svc = service(prisma, transitions)
    const actions = new IntigoActionsService(prisma as never, svc, costsStub() as never)
    const res = await actions.cancelForOrderCancel('t1', 'ord-9', { userId: 'u1' }, impl)
    expect(res).toMatchObject({ handled: true, kind: 'warehouse', orderTarget: 'RETURN_IN_TRANSIT' })
    expect(transitions.transition).toHaveBeenCalledWith(
      'ord-9',
      'RETURN_IN_TRANSIT',
      expect.objectContaining({ source: 'shipping' }),
    )
  })
})

describe('Intigo polling cadence', () => {
  it('defaults to 60 min and maps the old 6 h default', () => {
    expect(parseIntigoSettings({}).pollingMinutes).toBe(60)
    expect(parseIntigoSettings({ pollingMinutes: 360 }).pollingMinutes).toBe(60)
    expect(parseIntigoSettings({ pollingMinutes: 180 }).pollingMinutes).toBe(180)
  })

  it('polls due accounts even when a webhook arrived recently', async () => {
    const account = {
      ...ACCOUNT,
      lastWebhookAt: new Date(),
      settingsJson: { pickupByWarehouse: { 'wh-1': 3 }, pollingMinutes: 60, lastPolledAt: new Date(Date.now() - 90 * 60_000).toISOString() },
    }
    const stub = prismaStub([])
    stub.prisma.carrierAccount.findMany = async () => [account]
    stub.prisma.carrierAccount.update = async () => account
    stub.prisma.order.findMany = async () => []
    const svc = service(stub.prisma)
    const polled = await svc.pollDueAccounts(async () => jsonResponse(200, { parcels: [] }))
    expect(polled).toBe(1)
  })
})

describe('Intigo pickup index (Ramassage → print)', () => {
  const warehouse = {
    id: 'wh-1',
    name: 'Entrepôt principal',
    isDefault: true,
    address: 'Rue Des Coings',
    city: "Jardins de l'Aouina",
    governorate: 'Tunis',
  }

  function pickupPrisma(account: { id: string; settingsJson: unknown }) {
    const stub = prismaStub([orderRow()])
    const prisma = stub.prisma as Record<string, unknown>
    prisma.carrierAccount = {
      ...(stub.prisma.carrierAccount as object),
      findFirst: async () => account,
      findUnique: async ({ where }: { where: { id: string } }) => (where.id === account.id ? account : null),
      update: async (args: { data?: { settingsJson?: unknown } }) => {
        if (args.data?.settingsJson) account.settingsJson = args.data.settingsJson
        return account
      },
    }
    prisma.warehouse = {
      ...(stub.prisma.warehouse as object),
      findMany: async () => [warehouse],
    }
    prisma.tenantCompany = { findUnique: async () => null }
    prisma.carrierRegion = {
      findMany: async () => [
        {
          externalId: 11,
          name: 'Tunis',
          matchedGov: 'Tunis',
          matchKind: 'matched',
          parentExternalId: null,
        },
      ],
    }
    return stub
  }

  it('maps the warehouse to the Intigo pickup index, then print creates with that pickup_index', async () => {
    const account = {
      ...ACCOUNT,
      settingsJson: { pickupByWarehouse: {}, pickupIdByWarehouse: {} },
    }
    const stub = pickupPrisma(account)
    const bodies: Array<{ pickup_index?: number }> = []
    const { impl, calls } = fetchReturning((url, method) => {
      if (method === 'GET' && url.includes('/pickup-addresses')) {
        return jsonResponse(200, {
          success: true,
          pickup_addresses: [
            {
              id: 21,
              index: 0,
              street_address: 'Rue Des Coings',
              city_name: 'Tunis',
              district_name: "Jardins de l'Aouina",
              has_gps: true,
            },
          ],
        })
      }
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      if (method === 'POST' && url.includes('batch-by-name')) {
        return jsonResponse(201, {
          success: true,
          total: 1,
          created: 1,
          failed: 0,
          results: [{ index: 0, success: true, nid: 'NID-PICKUP', error: null, district_fallback: null }],
        })
      }
      throw new Error(`URL inattendue ${method} ${url}`)
    })
    const svc = service(stub.prisma)
    const synced = await svc.syncWarehousePickups('t1', 'acc-1', { fetchImpl: impl })
    expect(synced.settings.pickupByWarehouse['wh-1']).toBe(0)
    expect(synced.items[0]).toMatchObject({
      status: 'synced',
      intigoPickupIndex: 0,
      intigoLabel: "Rue Des Coings, Jardins de l'Aouina, Tunis",
    })
    expect(calls.some((c) => c.method === 'POST' && c.url.includes('/pickup-addresses'))).toBe(false)

    const described = await svc.describePickupSync('t1', 'acc-1')
    expect(described[0]?.status).toBe('synced')
    expect(described[0]?.intigoPickupIndex).toBe(0)

    const printed = await svc.createParcelsForOrders({
      account: account as never,
      orders: [orderRow()] as never,
      fetchImpl: async (input) => {
        if (input.method === 'POST' && input.url.includes('batch-by-name') && input.body) {
          const payload = JSON.parse(input.body) as { parcels?: Array<{ pickup_index?: number }> }
          bodies.push(...(payload.parcels ?? []))
        }
        return impl(input)
      },
    })
    expect(printed.get('ord-1')).toMatchObject({ ok: true, trackingNumber: 'NID-PICKUP' })
    expect(bodies[0]?.pickup_index).toBe(0)
  })

  it('reads the Partner V3 pickup_addresses list and create wrappers', async () => {
    expect(
      pickupAddressRows({
        success: true,
        pickup_addresses: [{ id: 1, index: 0, street_address: 'Rue Des Coings' }],
      }),
    ).toHaveLength(1)
    expect(unwrapPickupAddress({ success: true, pickup_address: { id: 4, index: 0 } })).toMatchObject({
      id: 4,
      index: 0,
    })

    const client = new IntigoClient('test-key-99', async () =>
      jsonResponse(200, {
        success: true,
        pickup_addresses: [
          {
            id: 21,
            index: 0,
            street_address: 'Rue Des Coings',
            city_name: 'Tunis',
            district_name: "Jardins de l'Aouina",
            has_gps: true,
          },
        ],
      }),
    )
    await expect(client.listPickupAddresses()).resolves.toEqual([
      expect.objectContaining({ id: 21, index: 0, street_address: 'Rue Des Coings' }),
    ])
  })

  it('does not treat a pickup id without an index as configured', async () => {
    const account = {
      ...ACCOUNT,
      settingsJson: { pickupByWarehouse: {}, pickupIdByWarehouse: { 'wh-1': 21 } },
    }
    const stub = pickupPrisma(account)
    const svc = service(stub.prisma)
    const described = await svc.describePickupSync('t1', 'acc-1')
    expect(described[0]?.status).not.toBe('synced')
    expect(described[0]?.intigoPickupIndex).toBeNull()
  })

  it('never auto-creates an Intigo pickup address and skips addresses without GPS', async () => {
    const account = {
      ...ACCOUNT,
      // Saved link points at the GPS-less address After Lead used to create.
      settingsJson: { pickupByWarehouse: { 'wh-1': 1 }, pickupIdByWarehouse: { 'wh-1': 99 } },
    }
    const stub = pickupPrisma(account)
    const { impl, calls } = fetchReturning((url, method) => {
      if (method === 'GET' && url.includes('/pickup-addresses')) {
        return jsonResponse(200, {
          success: true,
          pickup_addresses: [
            { id: 21, index: 0, street_address: 'Jardin laouina', city_name: 'Tunis', district_name: 'Aouina', has_gps: true },
            { id: 99, index: 1, street_address: "Jardins de l'Aouina", city_name: 'Tunis', district_name: null, has_gps: false },
          ],
        })
      }
      throw new Error(`URL inattendue ${method} ${url}`)
    })
    const svc = service(stub.prisma)
    const synced = await svc.syncWarehousePickups('t1', 'acc-1', { fetchImpl: impl })
    expect(synced.settings.pickupByWarehouse['wh-1']).toBe(0)
    expect(synced.settings.pickupIdByWarehouse['wh-1']).toBe(21)
    expect(synced.items[0]).toMatchObject({ status: 'synced', intigoPickupIndex: 0 })
    expect(calls.some((c) => c.method === 'POST' && c.url.includes('/pickup-addresses'))).toBe(false)
  })

  it('reports an error (and clears the link) when no Intigo pickup address has GPS', async () => {
    const account = {
      ...ACCOUNT,
      settingsJson: { pickupByWarehouse: { 'wh-1': 1 }, pickupIdByWarehouse: { 'wh-1': 99 } },
    }
    const stub = pickupPrisma(account)
    const { impl, calls } = fetchReturning((url, method) => {
      if (method === 'GET' && url.includes('/pickup-addresses')) {
        return jsonResponse(200, {
          success: true,
          pickup_addresses: [{ id: 99, index: 1, street_address: "Jardins de l'Aouina", has_gps: false }],
        })
      }
      throw new Error(`URL inattendue ${method} ${url}`)
    })
    const svc = service(stub.prisma)
    const synced = await svc.syncWarehousePickups('t1', 'acc-1', { fetchImpl: impl })
    expect(synced.items[0]?.status).toBe('error')
    expect(synced.items[0]?.error).toMatch(/GPS/)
    expect(synced.settings.pickupByWarehouse['wh-1']).toBeUndefined()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('normalizes pickup streets for matching (accents, articles, plural, punctuation)', () => {
    expect(normalizePickupStreet("Jardins de l'Aouina")).toBe(normalizePickupStreet('Jardin  Aouina'))
    expect(normalizePickupStreet('Rue Des Coings')).toBe(normalizePickupStreet('rue coing'))
    expect(normalizePickupStreet('')).toBe('')
  })

  it('print syncs a missing pickup index from GET /v3/pickup-addresses/ then creates with it', async () => {
    const account = {
      ...ACCOUNT,
      settingsJson: { pickupByWarehouse: {}, pickupIdByWarehouse: { 'wh-1': 21 } },
    }
    const stub = pickupPrisma(account)
    const bodies: Array<{ pickup_index?: number }> = []
    const { impl } = fetchReturning((url, method) => {
      if (method === 'GET' && url.includes('/pickup-addresses')) {
        return jsonResponse(200, {
          success: true,
          pickup_addresses: [
            {
              id: 21,
              index: 0,
              street_address: 'Rue Des Coings',
              city_name: 'Tunis',
              district_name: "Jardins de l'Aouina",
              has_gps: true,
            },
          ],
        })
      }
      if (url.includes('/parcels/?search=')) {
        return jsonResponse(200, { success: true, parcels: [], pagination: { page: 1, total: 0 } })
      }
      if (method === 'POST' && url.includes('batch-by-name')) {
        return jsonResponse(201, {
          success: true,
          total: 1,
          created: 1,
          failed: 0,
          results: [{ index: 0, success: true, nid: 'NID-PICKUP', error: null, district_fallback: null }],
        })
      }
      throw new Error(`URL inattendue ${method} ${url}`)
    })
    const svc = service(stub.prisma)
    const printed = await svc.createParcelsForOrders({
      account: account as never,
      orders: [orderRow()] as never,
      fetchImpl: async (input) => {
        if (input.method === 'POST' && input.url.includes('batch-by-name') && input.body) {
          const payload = JSON.parse(input.body) as { parcels?: Array<{ pickup_index?: number }> }
          bodies.push(...(payload.parcels ?? []))
        }
        return impl(input)
      },
    })
    expect(printed.get('ord-1')).toMatchObject({ ok: true, trackingNumber: 'NID-PICKUP' })
    expect(bodies[0]?.pickup_index).toBe(0)
    expect(parseIntigoSettings(account.settingsJson).pickupByWarehouse['wh-1']).toBe(0)
  })
})
