import {
  maskAddress,
  maskChanges,
  maskPhone,
  truncateIp,
} from './activity-masking'
import { computeRowHash, GENESIS_HASH } from './activity-hash'

describe('activity-masking', () => {
  it('masque téléphone et adresse', () => {
    expect(maskPhone('98561564')).toBe('98 *** 564')
    expect(maskAddress('12 rue de la Liberté Tunis')).toBe('12 rue…')
  })

  it('redacte secrets et masque PII dans changes', () => {
    const masked = maskChanges({
      password: { before: 'a', after: 'b' },
      phone: { before: '98111222', after: '98333444' },
      status: { before: 'PENDING', after: 'CANCELLED' },
    })
    expect(masked!.password).toEqual({ before: '[redacted]', after: '[redacted]' })
    expect(String(masked!.phone!.after)).toContain('***')
    expect(masked!.status).toEqual({ before: 'PENDING', after: 'CANCELLED' })
  })

  it('tronque IP en /24', () => {
    expect(truncateIp('203.0.113.45')).toBe('203.0.113.0/24')
  })
})

describe('activity-hash', () => {
  it('chaîne stable', () => {
    const row = {
      id: 'al_1',
      tenantId: 't1',
      occurredAt: '2026-10-29T10:00:00.000Z',
      action: 'order.cancelled',
      actorType: 'USER',
      actorId: 'u1',
      entityType: 'Order',
      entityId: 'o1',
      result: 'SUCCESS',
    }
    const h1 = computeRowHash(GENESIS_HASH, row)
    const h2 = computeRowHash(GENESIS_HASH, row)
    expect(h1).toBe(h2)
    const h3 = computeRowHash(h1, { ...row, id: 'al_2' })
    expect(h3).not.toBe(h1)
  })
})
