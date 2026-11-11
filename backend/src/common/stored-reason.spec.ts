import { reasonWithCode, storedReason } from './stored-reason'

describe('stored reasons', () => {
  it('stores the FR text with its code and params', () => {
    expect(storedReason('fifoPick')).toEqual({ reason: 'Préparation FIFO', reasonCode: 'fifoPick' })
    expect(storedReason('poReceipt', { number: 'PO-7' })).toEqual({
      reason: 'Réception BC PO-7',
      reasonCode: 'poReceipt',
      reasonParams: { number: 'PO-7' },
    })
  })

  it('finds the code of a known reason text', () => {
    expect(reasonWithCode('Lot L-3 (sans scan)')).toEqual({
      reason: 'Lot L-3 (sans scan)',
      reasonCode: 'lotNoScan',
      reasonParams: { ref: 'L-3' },
    })
    expect(reasonWithCode('import_csv')).toEqual({ reason: 'import_csv', reasonCode: 'csvImport' })
  })

  it('leaves free text and machine reasons without a code', () => {
    expect(reasonWithCode('Client a cassé le carton')).toEqual({ reason: 'Client a cassé le carton', reasonCode: null })
    expect(reasonWithCode('carrier:SHIPPED→DELIVERED')).toEqual({
      reason: 'carrier:SHIPPED→DELIVERED',
      reasonCode: null,
    })
    expect(reasonWithCode(undefined)).toEqual({ reason: null, reasonCode: null })
  })
})
