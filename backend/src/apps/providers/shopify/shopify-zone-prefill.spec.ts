import { mapShopifyOrder } from './shopify-mapper'

const base = { id: 1, name: '#1', created_at: '2026-01-01T00:00:00Z', total_price: '30', line_items: [] }
const ship = (a: Record<string, unknown>) =>
  mapShopifyOrder({ ...base, shipping_address: { first_name: 'A', last_name: 'B', phone: '+21622333444', address1: '1 rue X', ...a } }).shipping

describe('Shopify import: gouvernorat + délégation prefill (only certain matches)', () => {
  it('prefills both from city + province, accents and case ignored', () => {
    expect(ship({ city: 'la marsa', province: 'tunis' })).toMatchObject({ governorate: 'Tunis', city: 'La Marsa' })
  })

  it('reads a délégation written as a whole part of the address when the city is free text', () => {
    expect(ship({ city: 'Cité Jardins', province: 'Tunis', address1: '12 rue X, La Marsa' })).toMatchObject({
      governorate: 'Tunis',
      city: 'La Marsa',
    })
  })

  it('a délégation of another gouvernorat is not guessed (La Marsa under Ariana): délégation left empty', () => {
    expect(ship({ city: 'La Marsa', province: 'Ariana' })).toMatchObject({ governorate: 'Ariana', city: '' })
  })

  it('free text or the gouvernorat name alone leaves the délégation empty', () => {
    expect(ship({ city: 'Ennasr 2', province: 'Ariana' })).toMatchObject({ governorate: 'Ariana', city: '' })
    expect(ship({ city: 'Sfax', province: 'Sfax' })).toMatchObject({ governorate: 'Sfax', city: '' })
  })

  it('the address typed by the customer is always kept', () => {
    expect(ship({ city: 'Ennasr 2', province: 'Ariana' }).raw).toContain('Ennasr 2')
  })
})
