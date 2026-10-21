import { describe, expect, it } from 'vitest'

import type { ScanVerification } from '@/lib/shipping-api'

/**
 * Miroir de la règle doublon du ScanBatchModal (sans React) :
 * Doublon seulement si une ligne OK existe déjà pour orderId.
 * Sinon la ligne erreur est mise à jour sur place.
 */
function applyScanResult(
  rows: Array<{ id: string; orderId?: string; verification: ScanVerification; message: string }>,
  res: { orderId?: string; verification: ScanVerification; message: string },
): {
  rows: typeof rows
  status: 'doublon' | 'update' | 'append'
} {
  if (
    res.orderId &&
    rows.some((r) => r.orderId === res.orderId && r.verification === 'ok')
  ) {
    return {
      status: 'doublon',
      rows: rows.map((r) =>
        r.orderId === res.orderId && r.verification === 'ok'
          ? { ...r, message: 'Doublon — déjà scanné' }
          : r,
      ),
    }
  }
  if (res.orderId && rows.some((r) => r.orderId === res.orderId)) {
    return {
      status: 'update',
      rows: rows.map((r) =>
        r.orderId === res.orderId
          ? { ...r, verification: res.verification, message: res.message }
          : r,
      ),
    }
  }
  return {
    status: 'append',
    rows: [
      {
        id: 'new',
        orderId: res.orderId,
        verification: res.verification,
        message: res.message,
      },
      ...rows,
    ],
  }
}

describe('ScanBatchModal dedupe rules', () => {
  it('scan erreur puis re-scan OK → met à jour la ligne', () => {
    let rows: Array<{
      id: string
      orderId?: string
      verification: ScanVerification
      message: string
    }> = [
      {
        id: '1',
        orderId: 'o1',
        verification: 'not_found' as ScanVerification,
        message: 'Code inconnu',
      },
    ]
    const r1 = applyScanResult(rows, {
      orderId: 'o1',
      verification: 'ok',
      message: 'OK',
    })
    expect(r1.status).toBe('update')
    expect(r1.rows[0]!.verification).toBe('ok')
    rows = r1.rows

    const r2 = applyScanResult(rows, {
      orderId: 'o1',
      verification: 'ok',
      message: 'OK',
    })
    expect(r2.status).toBe('doublon')
    expect(r2.rows[0]!.message).toBe('Doublon — déjà scanné')
  })

  it('deux scans OK du même order → Doublon', () => {
    const rows = [
      { id: '1', orderId: 'o1', verification: 'ok' as ScanVerification, message: 'OK' },
    ]
    const r = applyScanResult(rows, { orderId: 'o1', verification: 'ok', message: 'OK' })
    expect(r.status).toBe('doublon')
  })
})
