import { isPhysicalVariant, physicalVariantWhere } from './gift-card'

describe('isPhysicalVariant', () => {
  it('exclut les variantes non expédiables', () => {
    expect(isPhysicalVariant({ requiresShipping: false, title: 'Robe', productTitle: 'Robe' })).toBe(false)
  })

  it('exclut les cartes cadeaux encore marquées expédiables (anciens imports)', () => {
    expect(isPhysicalVariant({ requiresShipping: true, title: '50 TND', productTitle: 'Gift Card Vea' })).toBe(false)
    expect(isPhysicalVariant({ requiresShipping: true, title: 'Carte cadeau 100', productTitle: 'Bon' })).toBe(false)
  })

  it('garde les produits physiques', () => {
    expect(isPhysicalVariant({ requiresShipping: true, title: 'M / Noir', productTitle: 'Robe' })).toBe(true)
    expect(isPhysicalVariant({ title: 'Default', productTitle: 'Sac' })).toBe(true)
  })

  it('le filtre Prisma exige requiresShipping et écarte les titres carte cadeau', () => {
    const where = physicalVariantWhere()
    expect(where.requiresShipping).toBe(true)
    const or = (where.NOT as { OR: unknown[] }).OR
    expect(or).toContainEqual({ product: { title: { contains: 'gift card', mode: 'insensitive' } } })
    expect(or).toContainEqual({ title: { contains: 'carte cadeau', mode: 'insensitive' } })
  })
})
