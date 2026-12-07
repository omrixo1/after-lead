import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { localizeScanVerify } from '@/lib/scan-verify-text'

const tEn = (key: MessageKey, vars?: Record<string, string | number>) => translate('en', key, vars)

describe('localizeScanVerify', () => {
  it('translates the FR backend message and status label', () => {
    const res = localizeScanVerify(
      {
        verification: 'wrong_status',
        message: 'Statut Reportée — non éligible',
        raw: 'X',
        status: 'POSTPONED',
        statusLabel: 'Reportée',
      },
      tEn,
    )
    expect(res.statusLabel).toBe('To call back')
    expect(res.message).toBe('Status To call back — not eligible')
  })

  it('builds the lot line from structured fields', () => {
    const res = localizeScanVerify(
      {
        verification: 'lot',
        message: 'Manifest L-1 · 3 colis — Retirer du carton : A1',
        raw: 'L-1',
        lotId: 'l1',
        lotRef: 'L-1',
        orderCount: 3,
        removeRefs: ['A1'],
        removeTotal: 1,
      },
      tEn,
    )
    expect(res.message).toBe('Manifest L-1 · 3 parcel(s) — Remove from the box: A1')
  })

  it('uses fixed keys for revoked lots and unknown codes', () => {
    expect(localizeScanVerify({ verification: 'revoked', message: 'x', raw: 'q', lotId: 'l' }, tEn).message).toBe(
      'Manifest cancelled / QR revoked',
    )
    expect(localizeScanVerify({ verification: 'not_found', message: 'Code inconnu', raw: 'q' }, tEn).message).toBe(
      'Code not recognised — scan the barcode on the label',
    )
    expect(localizeScanVerify({ verification: 'other_workspace', message: 'x', raw: 'q' }, tEn).message).toBe(
      'Label from another workspace',
    )
    expect(localizeScanVerify({ verification: 'label_stale', message: 'x', raw: 'q', orderId: 'o' }, tEn).message).toBe(
      'Outdated label — reprint it',
    )
  })
})
