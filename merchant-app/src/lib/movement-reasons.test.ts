import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { localizeMovementReason, localizeStoredReason } from '@/lib/movement-reasons'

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

  it('translates from the stored code first', () => {
    expect(localizeStoredReason({ reason: 'Préparation FIFO', reasonCode: 'fifoPick' }, en)).toBe('FIFO picking')
    expect(
      localizeStoredReason({ reason: 'Lot L-7 (sans scan)', reasonCode: 'lotNoScan', reasonParams: { ref: 'L-7' } }, en),
    ).toBe('Manifest L-7 (no scan)')
    expect(
      localizeStoredReason(
        { reason: 'x', reasonCode: 'shortPick', reasonParams: { reason: 'Rupture emplacement' } },
        en,
      ),
    ).toBe('Short pick: Location out of stock')
    expect(localizeStoredReason({ reason: 'Texte libre', reasonCode: 'unknown-code' }, en)).toBe('Texte libre')
  })

  it('maps legacy order history reasons', () => {
    expect(localizeStoredReason({ reason: 'Manifeste M-12 — enlèvement validé' }, en)).toBe(
      'Manifest M-12 — pickup validated',
    )
    expect(localizeStoredReason({ reason: 'Lot L-3 (sans scan)' }, en)).toBe('Manifest L-3 (no scan)')
    expect(localizeStoredReason({ reason: 'Échec livraison : Client absent' }, en)).toBe(
      'Delivery failed: Client absent',
    )
  })

  it('keeps free-text reasons and empty values', () => {
    expect(localizeMovementReason('MOVE A-01 → B-02', en)).toBe('MOVE A-01 → B-02')
    expect(localizeMovementReason('Client a cassé le carton', en)).toBe('Client a cassé le carton')
    expect(localizeMovementReason(null, en)).toBe('')
  })
})
