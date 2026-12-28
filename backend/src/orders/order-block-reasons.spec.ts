import { isShelfReleaseJson, shelfReleaseJson } from '../inventory/shelf-release'
import {
  isMissingTemplateError,
  missingTemplateVariantId,
  orderBlockReasons,
} from './order-block-reasons'

describe('orderBlockReasons', () => {
  it('flags a missing pack template from parcel wait', () => {
    expect(
      orderBlockReasons({
        parcelWaitJson: [{ templateId: null, name: 'Pack Duo', qty: 1, reason: 'NO_TEMPLATE', variantId: 'v1' }],
      }),
    ).toEqual(['no_template'])
    expect(missingTemplateVariantId([{ reason: 'NO_TEMPLATE', variantId: 'v1' }])).toBe('v1')
  })

  it('flags a carrier send error separately from a missing template', () => {
    expect(orderBlockReasons({ shipmentLastError: 'Intigo timeout' })).toEqual(['carrier'])
    expect(
      orderBlockReasons({
        shipmentLastError: 'Aucun sac prêt défini pour ce produit',
        parcelWaitJson: [{ reason: 'NO_TEMPLATE', variantId: 'v1' }],
      }),
    ).toEqual(['no_template'])
  })

  it('keeps both reasons when the template is missing and the carrier also failed', () => {
    expect(
      orderBlockReasons({
        shipmentLastError: 'Intigo 500',
        parcelWaitJson: [{ reason: 'NO_TEMPLATE', variantId: 'v1' }],
      }),
    ).toEqual(['no_template', 'carrier'])
  })

  it('is clear after a one-off shelf release with no carrier error', () => {
    const marker = shelfReleaseJson('Rupture colis prêts')
    expect(isShelfReleaseJson(marker)).toBe(true)
    expect(orderBlockReasons({ parcelWaitJson: marker })).toEqual([])
  })

  it('ignores released orders', () => {
    expect(
      orderBlockReasons({
        releasedToWarehouseAt: new Date(),
        shipmentLastError: 'Intigo timeout',
      }),
    ).toEqual([])
  })

  it('detects the stored missing-template message', () => {
    expect(isMissingTemplateError('Aucun sac prêt défini pour ce produit')).toBe(true)
    expect(isMissingTemplateError('Intigo timeout')).toBe(false)
  })
})
