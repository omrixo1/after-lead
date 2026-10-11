import {
  resolveInternePipelineCode,
  resolveOrderDeliveryStatus,
  type OrderDeliveryStatusInput,
} from './order-delivery-status.util'

function base(overrides: Partial<OrderDeliveryStatusInput> = {}): OrderDeliveryStatusInput {
  return {
    channelFulfillmentStatus: 'fulfilled',
    ...overrides,
  }
}

describe('resolveInternePipelineCode', () => {
  it('prioritizes COD terminal statuses', () => {
    expect(
      resolveInternePipelineCode(
        base({
          internalDeliveryStatus: 'returned',
          packStatus: 'DELIVERED',
        }),
      ),
    ).toBe('returned')
  })

  it('uses pack OUT_FOR_DELIVERY over stale COD pending', () => {
    expect(
      resolveInternePipelineCode(
        base({
          internalDeliveryStatus: 'pending',
          packStatus: 'OUT_FOR_DELIVERY',
        }),
      ),
    ).toBe('out_for_delivery')
  })
})

describe('resolveOrderDeliveryStatus — LIVRAISON_INTERNE', () => {
  it('maps delivered pack to Livré', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: 'confirmed',
        deliveryType: 'internal',
        packStatus: 'DELIVERED',
      }),
    )
    expect(r).toMatchObject({
      code: 'delivered',
      label: 'Livré',
      source: 'pack_pick',
    })
  })

  it('shows En confirmation when COD pending', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: 'pending',
      }),
    )
    expect(r).toMatchObject({
      code: 'not_in_pipeline',
      label: 'En confirmation',
      source: 'cod',
    })
  })

  it('falls back to channel when never entered pipeline', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: null,
        packStatus: null,
        channelFulfillmentStatus: 'fulfilled',
      }),
    )
    expect(r).toMatchObject({
      code: 'fulfilled',
      label: 'fulfilled',
      source: 'channel',
      channelFulfillmentStatus: 'fulfilled',
    })
  })

  it('dash when never entered and channel empty', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: null,
        packStatus: null,
        channelFulfillmentStatus: null,
      }),
    )
    expect(r).toMatchObject({ code: 'unknown', label: '—', source: 'channel' })
  })

  it('uses ERP returned', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        erpOrderStatus: 'RETURNED',
        codStatus: 'confirmed',
      }),
    )
    expect(r).toMatchObject({ code: 'returned', label: 'Retour', source: 'erp' })
  })
})

describe('resolveOrderDeliveryStatus — LIVRAISON_EXTERNE', () => {
  it('maps PACKED to À préparer', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_EXTERNE',
        codStatus: 'confirmed',
        deliveryType: 'shipper',
        packStatus: 'PACKED',
      }),
    )
    expect(r).toMatchObject({
      code: 'pending_handover',
      label: 'À préparer',
      source: 'pack_pick',
    })
  })

  it('maps HANDED_TO_CARRIER to Chez transporteur', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_EXTERNE',
        packStatus: 'HANDED_TO_CARRIER',
      }),
    )
    expect(r).toMatchObject({
      code: 'handed_to_carrier',
      label: 'Chez transporteur',
      source: 'pack_pick',
    })
  })

  it('never emits out_for_delivery from interne COD fields', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_EXTERNE',
        codStatus: 'confirmed',
        internalDeliveryStatus: 'out_for_delivery',
        packStatus: 'ASSIGNED',
      }),
    )
    expect(r.code).not.toBe('out_for_delivery')
    expect(r.label).toBe('À préparer')
  })

  it('falls back to channel when no pipeline data', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_EXTERNE',
        channelFulfillmentStatus: 'unfulfilled',
      }),
    )
    expect(r).toMatchObject({
      code: 'unfulfilled',
      label: 'unfulfilled',
      source: 'channel',
    })
  })
})

describe('resolveOrderDeliveryStatus — FULFILLMENT_CENTER', () => {
  it('maps dispatched FC to Expédié', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'FULFILLMENT_CENTER',
        fulfillmentCenterDispatchedAt: '2026-05-18T10:00:00.000Z',
      }),
    )
    expect(r).toMatchObject({ code: 'shipped', label: 'Expédié', source: 'fc' })
  })

  it('maps confirmed COD awaiting dispatch to Fulfillment', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'FULFILLMENT_CENTER',
        codStatus: 'confirmed',
      }),
    )
    expect(r).toMatchObject({
      code: 'pending_fc_dispatch',
      label: 'Fulfillment',
      source: 'cod',
    })
  })

  it('maps cod shipped to Expédié', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'FULFILLMENT_CENTER',
        codStatus: 'shipped',
      }),
    )
    expect(r).toMatchObject({ code: 'shipped', label: 'Expédié', source: 'fc' })
  })
})

describe('resolveOrderDeliveryStatus — channel fallback', () => {
  it('uses channel fulfillment when no config', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        channelFulfillmentStatus: 'fulfilled',
      }),
    )
    expect(r).toMatchObject({
      code: 'fulfilled',
      label: 'fulfilled',
      source: 'channel',
      channelFulfillmentStatus: 'fulfilled',
    })
  })

  it('returns dash when channel and pipeline absent', () => {
    const r = resolveOrderDeliveryStatus(base({ channelFulfillmentStatus: null }))
    expect(r).toMatchObject({ code: 'unknown', label: '—', source: 'channel' })
  })
})
