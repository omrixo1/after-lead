import { classifyLeadRows, leadPhoneKey, leadPhoneNormalized, previewCounts, rowsToImport } from './lead-import-classify'
import { isUntouchedLead } from './lead-import-untouched'
import { isUnconfirmedLead, leadConfirmBlockReason, leadReservesStock } from './lead-import-kpi'

describe('lead import phone classification', () => {
  it('normalizes 8 digits, +216 and leading 0 the same way as phoneNormalized', () => {
    expect(leadPhoneNormalized('22100187')).toBe('+21622100187')
    expect(leadPhoneNormalized('+216 22 100 187')).toBe('+21622100187')
    expect(leadPhoneNormalized('022100187')).toBe('+21622100187')
    expect(leadPhoneNormalized('123')).toBeNull()
    expect(leadPhoneNormalized('')).toBeNull()
  })

  it('keys stored 8-digit phones the same as +216 numbers', () => {
    expect(leadPhoneKey('22100187')).toBe('+21622100187')
    expect(leadPhoneKey('+21622100187')).toBe('+21622100187')
    expect(leadPhoneKey('21622100187')).toBe('+21622100187')
  })

  it('flags file duplicates, existing open/30-day orders, blacklist and invalids', () => {
    const now = new Date('2026-12-27T12:00:00Z')
    const existing = new Map([
      [
        '+21622100187',
        [{ id: 'ord-open', externalNumber: '#M1', status: 'PENDING', createdAt: new Date('2026-12-01T00:00:00Z') }],
      ],
      [
        '+21698111222',
        [{ id: 'ord-old', externalNumber: '#M2', status: 'DELIVERED', createdAt: new Date('2026-12-20T00:00:00Z') }],
      ],
    ])
    const rows = classifyLeadRows(
      [
        { phone: '22100187' },
        { phone: '22100187', name: 'Dup fichier' },
        { phone: '98111222' },
        { phone: '55123456' },
        { phone: 'abc' },
        { phone: '20111222', name: 'Nouveau' },
      ],
      existing,
      new Set(['+21655123456']),
      now,
    )
    expect(rows.map((r) => r.bucket)).toEqual([
      'existingDuplicate',
      'fileDuplicate',
      'existingDuplicate',
      'blacklist',
      'invalid',
      'valid',
    ])
    expect(rows[0]?.existingOrderId).toBe('ord-open')
    expect(previewCounts(rows)).toMatchObject({
      valid: 1,
      fileDuplicate: 1,
      existingDuplicate: 2,
      blacklist: 1,
      invalid: 1,
    })
    expect(rowsToImport(rows, false).map((r) => r.phone)).toEqual(['+21620111222'])
    expect(rowsToImport(rows, true).map((r) => r.bucket)).toEqual([
      'existingDuplicate',
      'fileDuplicate',
      'existingDuplicate',
      'valid',
    ])
  })

  it('does not treat a closed order older than 30 days as a duplicate', () => {
    const now = new Date('2026-12-27T12:00:00Z')
    const existing = new Map([
      [
        '+21620111222',
        [{ id: 'ord-stale', externalNumber: '#M9', status: 'DELIVERED', createdAt: new Date('2026-11-01T00:00:00Z') }],
      ],
    ])
    const rows = classifyLeadRows([{ phone: '20111222' }], existing, new Set(), now)
    expect(rows[0]?.bucket).toBe('valid')
  })
})

describe('lead import untouched + KPI / stock / confirm', () => {
  const snap = { name: 'Lead', note: null, lines: [] }
  const base = {
    status: 'PENDING',
    attemptCount: 0,
    confirmedAt: null,
    customerName: 'Lead',
    internalNote: null,
    shippingAddress: '',
    shippingCity: '',
    shippingGov: null,
    lines: [],
    raw: { leadImport: snap },
  }

  it('keeps a never-called never-edited lead cancellable', () => {
    expect(isUntouchedLead(base, 0)).toBe(true)
  })

  it('does not cancel a lead that was called or edited', () => {
    expect(isUntouchedLead(base, 1)).toBe(false)
    expect(isUntouchedLead({ ...base, customerName: 'Sami' }, 0)).toBe(false)
    expect(isUntouchedLead({ ...base, shippingGov: 'Tunis' }, 0)).toBe(false)
    expect(isUntouchedLead({ ...base, lines: [{ title: 'Sérum', quantity: 1 }] }, 0)).toBe(false)
  })

  it('treats a lead as unconfirmed until confirmedAt is set', () => {
    expect(isUnconfirmedLead({ isLead: true, confirmedAt: null })).toBe(true)
    expect(isUnconfirmedLead({ isLead: true, confirmedAt: new Date() })).toBe(false)
    expect(isUnconfirmedLead({ isLead: false, confirmedAt: null })).toBe(false)
  })

  it('imported PENDING leads reserve nothing', () => {
    expect(leadReservesStock('PENDING')).toBe(false)
    expect(leadReservesStock('CONFIRMED')).toBe(true)
  })

  it('blocks confirm until a product and gouvernorat + délégation are set', () => {
    expect(leadConfirmBlockReason({ lines: [], shippingGov: null, shippingCity: '' })).toBe('empty')
    expect(
      leadConfirmBlockReason({
        lines: [{ title: 'Sérum', quantity: 1 }],
        shippingGov: null,
        shippingCity: '',
      }),
    ).toBe('zone')
    expect(
      leadConfirmBlockReason({
        lines: [{ title: 'Sérum', quantity: 1 }],
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
      }),
    ).toBeNull()
  })
})
