import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { localizeMovementReason } from '@/lib/movement-reasons'

const en = (key: MessageKey, vars?: Record<string, string | number>) => translate('en', key, vars)
const fr = (key: MessageKey, vars?: Record<string, string | number>) => translate('fr', key, vars)

describe('localizeMovementReason', () => {
  it('translates stored system reasons with their variables', () => {
    expect(localizeMovementReason('Vente POS', en)).toBe('POS sale')
    expect(localizeMovementReason('Réception BC PO-0012', en)).toBe('PO PO-0012 received')
    expect(localizeMovementReason('Réception endommagée BC 7', en)).toBe('Damaged receipt, PO 7')
    expect(localizeMovementReason('correction', en)).toBe('Correction')
    expect(localizeMovementReason('Short pick : Rupture emplacement', en)).toBe('Short pick: Location out of stock')
  })

  it('maps stored machine codes', () => {
    expect(localizeMovementReason('import_csv', en)).toBe('CSV import')
    expect(localizeMovementReason('transfer→A-01-02', en)).toBe('Transfer to A-01-02')
    expect(localizeMovementReason('transfer←Dépôt', fr)).toBe('Transfert depuis Dépôt')
  })

  it('keeps free-text reasons and empty values', () => {
    expect(localizeMovementReason('MOVE A-01 → B-02', en)).toBe('MOVE A-01 → B-02')
    expect(localizeMovementReason('Client a cassé le carton', en)).toBe('Client a cassé le carton')
    expect(localizeMovementReason(null, en)).toBe('')
  })
})
