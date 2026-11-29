import { BadRequestException } from '@nestjs/common'

import { mapShopifyOrder } from '../apps/providers/shopify/shopify-mapper'
import { mapWooOrder } from '../apps/providers/woocommerce/woocommerce-mapper'
import { addressDetailsPatch, storeZip } from './address-details'

describe('address details', () => {
  it('keeps only the fields sent, trimmed; blank clears', () => {
    expect(addressDetailsPatch({})).toEqual({})
    expect(addressDetailsPatch({ shippingLandmark: '  près de la  mosquée ', shippingLocality: '' })).toEqual({
      shippingLandmark: 'près de la mosquée',
      shippingLocality: null,
    })
    expect(addressDetailsPatch({ shippingZip: ' 2070 ' })).toEqual({ shippingZip: '2070' })
    expect(addressDetailsPatch({ shippingZip: null })).toEqual({ shippingZip: null })
  })

  it('a typed code postal must be 4 digits; a bad one from a store is dropped', () => {
    expect(() => addressDetailsPatch({ shippingZip: '207' })).toThrow(BadRequestException)
    expect(() => addressDetailsPatch({ shippingZip: 'abcd' })).toThrow(BadRequestException)
    expect(storeZip('20 70')).toBe('2070')
    expect(storeZip('75001-X')).toBeNull()
    expect(storeZip(undefined)).toBeNull()
  })

  it('Shopify: the address as typed by the customer and its code postal', () => {
    const o = mapShopifyOrder({
      id: 1,
      name: '#1',
      created_at: '2026-11-29T10:00:00Z',
      total_price: '10',
      line_items: [],
      shipping_address: {
        name: 'A B',
        phone: '22111222',
        address1: 'Rue 1',
        address2: 'Appt 3',
        city: 'Marsa',
        province: 'Tunis',
        zip: '2070',
      },
    })
    expect(o.shipping.raw).toBe('Rue 1, Appt 3, Marsa, Tunis, 2070')
    expect(o.shipping.zip).toBe('2070')
  })

  it('WooCommerce: shipping address first, billing when shipping is empty', () => {
    const o = mapWooOrder({
      id: 2,
      number: '2',
      date_created: '2026-11-29T10:00:00',
      total: '10',
      line_items: [],
      billing: { first_name: 'A', phone: '22111222', address_1: 'Rue B', city: 'Sfax', postcode: '3000' },
      shipping: {},
    })
    expect(o.shipping.raw).toBe('Rue B, Sfax, 3000')
    expect(o.shipping.zip).toBe('3000')
  })
})
