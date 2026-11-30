import { OrderStatus } from '@prisma/client'

import { buildLookupGuidance } from './order-lookup.guidance'

describe('buildLookupGuidance', () => {
  it('PACKING → emballer', () => {
    const g = buildLookupGuidance({
      status: OrderStatus.PACKING,
      cancelled: false,
    })
    expect(g.tone).toBe('info')
    expect(g.title).toMatch(/emballé/i)
  })

  it('READY_TO_SHIP → livreur', () => {
    const g = buildLookupGuidance({
      status: OrderStatus.READY_TO_SHIP,
      cancelled: false,
    })
    expect(g.tone).toBe('warning')
    expect(g.title).toMatch(/livreur/i)
  })

  it('SHIPPED with manifest', () => {
    const g = buildLookupGuidance({
      status: OrderStatus.SHIPPED,
      cancelled: false,
      shippedAt: new Date('2026-10-14T10:00:00Z'),
      manifest: { code: 'M-0012', status: 'CLOSED', courierLabel: 'Ali' },
    })
    expect(g.title).toContain('14/10')
    expect(g.title).toContain('M-0012')
    expect(g.title).toContain('Ali')
  })

  it('CANCELLED → danger', () => {
    const g = buildLookupGuidance({
      status: OrderStatus.CANCELLED,
      cancelled: true,
    })
    expect(g.tone).toBe('danger')
    expect(g.title).toMatch(/ne pas expédier/i)
  })

  it('revoked token → ancienne étiquette', () => {
    const g = buildLookupGuidance({
      status: OrderStatus.SHIPPED,
      cancelled: false,
      revokedToken: true,
    })
    expect(g.tone).toBe('danger')
    expect(g.title).toMatch(/ancienne étiquette/i)
  })

  it('STORE_PICKUP ne part pas avec le livreur', () => {
    const g = buildLookupGuidance({ status: OrderStatus.STORE_PICKUP, cancelled: false })
    expect(g.title).toMatch(/retrait/i)
    expect(g.title).toMatch(/livreur/i)
  })

  it('RETURN_QC demande une décision par ligne', () => {
    const g = buildLookupGuidance({ status: OrderStatus.RETURN_QC, cancelled: false })
    expect(g.detail).toMatch(/stock/i)
  })

  it('RETURN_IN_TRANSIT', () => {
    const g = buildLookupGuidance({
      status: OrderStatus.RETURN_IN_TRANSIT,
      cancelled: false,
    })
    expect(g.title).toMatch(/Retour/i)
  })
})
