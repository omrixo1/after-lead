import { OrderStatus } from '@prisma/client'

import { buildLookupGuidance } from '../orders/order-lookup.guidance'
import { apiHints, apiMessage, localizeApiResponse, requestLocale } from './api-text'

describe('api-text', () => {
  it('apiMessage keeps the FR message and exposes code + params', () => {
    expect(apiMessage('scan.manifest', { code: 'M-1' })).toEqual({
      message: 'Manifeste M-1',
      messageCode: 'scan.manifest',
      messageParams: { code: 'M-1' },
    })
  })

  it('rewrites message in the request language', () => {
    const res = localizeApiResponse({ kind: 'not_found', ...apiMessage('scan.noOrder') }, 'en')
    expect(res.message).toBe('Code not recognised — scan the barcode on the label')
    expect(localizeApiResponse({ ...apiMessage('pack.wrongItem', { item: 'Mug' }) }, 'ar').message).toBe(
      'المنتج «Mug» لا ينتمي إلى هذا الطلب',
    )
  })

  it('localizes lookup guidance, including status and manifest-status params', () => {
    const guidance = buildLookupGuidance({
      status: OrderStatus.SHIPPED,
      cancelled: false,
      shippedAt: new Date(2026, 10, 3),
      manifest: { code: 'MF-7', status: 'VALIDATED', courierLabel: 'Ali' },
    })
    expect(guidance.title).toBe('Expédiée le 03/11 — manifeste #MF-7 — livreur Ali')
    const res = localizeApiResponse({ guidance }, 'en')
    expect(res.guidance.title).toBe('Shipped on 03/11 — manifest #MF-7 — courier Ali')
    expect(res.guidance.detail).toBe('Manifest: Validated')
    const paid = localizeApiResponse({ guidance: buildLookupGuidance({ status: OrderStatus.PAID, cancelled: false }) }, 'en')
    expect(paid.guidance.title).toBe('COD collected')
  })

  it('picks the locale from ?locale= then Accept-Language', () => {
    expect(requestLocale({ headers: { 'accept-language': 'en-US,en;q=0.9' } })).toBe('en')
    expect(requestLocale({ headers: { 'accept-language': 'ar' } })).toBe('ar')
    expect(requestLocale({ headers: {}, query: { locale: 'en' } })).toBe('en')
    expect(requestLocale({ headers: {} })).toBe('fr')
  })

  it('apiHints exposes codes and keeps FR hints for older clients', () => {
    expect(apiHints(['analytics.noOrders'])).toEqual({
      emptyHints: ['Aucune commande sur la période.'],
      emptyHintCodes: [{ code: 'analytics.noOrders' }],
    })
    expect(apiHints([])).toEqual({ emptyHints: [], emptyHintCodes: [] })
  })
})
