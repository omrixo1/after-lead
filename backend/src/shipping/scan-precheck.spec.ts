import { isValidTnPhone, isZoneCovered, issueSentence, orderSnapshot, precheckOrder, type PrecheckOrder } from './scan-precheck'

const ok: PrecheckOrder = {
  status: 'CONFIRMED',
  cancelled: false,
  customerPhone: '+21690111222',
  shippingAddress: '10 rue de Test',
  shippingGov: 'Tunis',
  shippingCity: 'Bardo',
  isCod: true,
  cod: 27,
}

describe('scan precheck', () => {
  it('accepts an order the carrier can take', () => {
    expect(precheckOrder(ok, { coveredGovs: null })).toBeNull()
  })

  it('phone: 8 digits, with or without +216 / 0', () => {
    expect(isValidTnPhone('90111222')).toBe(true)
    expect(isValidTnPhone('+216 90 111 222')).toBe(true)
    expect(isValidTnPhone('090111222')).toBe(true)
    expect(isValidTnPhone('9011122')).toBe(false)
    expect(isValidTnPhone('')).toBe(false)
    expect(precheckOrder({ ...ok, customerPhone: '123' }, { coveredGovs: null })?.code).toBe('phone')
  })

  it('cod and zone; an empty street is not a send error', () => {
    expect(precheckOrder({ ...ok, shippingAddress: '   ' }, { coveredGovs: null })).toBeNull()
    expect(precheckOrder({ ...ok, cod: 0 }, { coveredGovs: null })?.code).toBe('cod')
    // Not cash on delivery: no amount to collect.
    expect(precheckOrder({ ...ok, isCod: false, cod: 0 }, { coveredGovs: null })).toBeNull()
    expect(precheckOrder({ ...ok, shippingGov: 'Atlantis', shippingCity: 'Nowhere' }, { coveredGovs: null })?.code).toBe('zone')
    expect(precheckOrder({ ...ok, shippingGov: null, shippingCity: '' }, { coveredGovs: null })?.code).toBe('zone')
  })

  it('delegation: a missing city is red by default and passes when the carrier does not require it', () => {
    const noCity = { ...ok, shippingGov: 'Tunis', shippingCity: '' }
    expect(precheckOrder(noCity, { coveredGovs: null })).toMatchObject({ code: 'delegation', severity: 'error' })
    expect(precheckOrder({ ...noCity, shippingCity: '   ' }, { coveredGovs: null })?.code).toBe('delegation')
    expect(precheckOrder(noCity, { coveredGovs: null, requireDelegation: false })).toBeNull()
    expect(issueSentence({ code: 'delegation', severity: 'error' }, 'Intigo')).toContain('Délégation manquante')
  })

  it('delegation_mismatch: a délégation of another gouvernorat never leaves, free text is left to the carrier', () => {
    const wrong = precheckOrder({ ...ok, shippingGov: 'Ariana', shippingCity: 'La Marsa' }, { coveredGovs: null })
    expect(wrong).toMatchObject({
      code: 'delegation_mismatch',
      severity: 'error',
      delegation: 'La Marsa',
      governorate: 'Ariana',
      actualGovernorate: 'Tunis',
    })
    expect(issueSentence(wrong!, 'Intigo')).toBe('« La Marsa » est dans le gouvernorat Tunis, pas Ariana : corrigez l’adresse.')
    expect(precheckOrder({ ...ok, shippingGov: 'Tunis', shippingCity: 'la marsa' }, { coveredGovs: null })).toBeNull()
    expect(precheckOrder({ ...ok, shippingGov: 'Ariana', shippingCity: 'Ennasr 2' }, { coveredGovs: null })).toBeNull()
  })

  it('shipper_product: a product not created on Shipper is red with its name; a missing SKU is told first', () => {
    const missing = [
      { label: 'Selling Plans Ski Wax — Special', reason: 'unlinked' as const },
      { label: 'Selling Plans Ski Wax — Sample', reason: 'unlinked' as const },
    ]
    const issue = precheckOrder({ ...ok, missingProducts: missing }, { coveredGovs: null })
    expect(issue).toMatchObject({
      code: 'shipper_product',
      severity: 'error',
      product: 'Selling Plans Ski Wax — Special, Selling Plans Ski Wax — Sample',
    })
    expect(issueSentence({ ...issue!, product: 'Selling Plans Ski Wax — Special' }, 'Shipper')).toBe(
      'Produit non créé sur Shipper : Selling Plans Ski Wax — Special',
    )
    const noSku = precheckOrder(
      { ...ok, missingProducts: [...missing, { label: 'Wax — Sans SKU', reason: 'sku_missing' as const }] },
      { coveredGovs: null },
    )
    expect(noSku).toMatchObject({ code: 'shipper_sku', product: 'Wax — Sans SKU' })
    // More than three names: the first three and « +N ».
    const many = Array.from({ length: 5 }, (_, i) => ({ label: `P${i}`, reason: 'unlinked' as const }))
    expect(precheckOrder({ ...ok, missingProducts: many }, { coveredGovs: null })?.product).toBe('P0, P1, P2 +2')
    // Nothing missing → the usual checks apply.
    expect(precheckOrder({ ...ok, missingProducts: [] }, { coveredGovs: null })).toBeNull()
  })

  it('zone: the carrier list wins when it is known', () => {
    const covered = new Set(['Tunis', 'Ariana'])
    expect(isZoneCovered('Tunis', null, covered)).toBe(true)
    expect(isZoneCovered('Sfax', null, covered)).toBe(false)
    expect(isZoneCovered('Sfax', null, null)).toBe(true)
    // The city is a fallback when the governorate is empty.
    expect(isZoneCovered('', 'Ariana', covered)).toBe(true)
  })

  it('cancelled and moved orders are blocked before anything else', () => {
    expect(precheckOrder({ ...ok, cancelled: true, customerPhone: '1' }, { coveredGovs: null })?.code).toBe('cancelled')
    const moved = precheckOrder({ ...ok, status: 'READY_TO_SHIP', stageName: 'Prêt à expédier' }, { coveredGovs: null })
    expect(moved).toMatchObject({ code: 'stage', stage: 'Prêt à expédier', severity: 'error' })
    expect(precheckOrder(ok, { coveredGovs: null, sent: true })?.code).toBe('sent')
  })

  it('an order already at a carrier (old flow) is red « Déjà envoyé à … », whatever its stage', () => {
    const at = precheckOrder({ ...ok, status: 'READY_TO_SHIP', sentAtCarrier: 'Intigo' }, { coveredGovs: null })
    expect(at).toMatchObject({ code: 'sent_carrier', severity: 'error', carrier: 'Intigo' })
    expect(issueSentence(at!, 'Shipper')).toBe('Déjà envoyé à Intigo : ne sera pas renvoyé.')
    expect(precheckOrder({ ...ok, cancelled: true, sentAtCarrier: 'Intigo' }, { coveredGovs: null })?.code).toBe('cancelled')
  })

  it('no carrier and a stale label block the line, before the address checks', () => {
    expect(precheckOrder({ ...ok, carrierMissing: true, customerPhone: '1' }, { coveredGovs: null })?.code).toBe('no_carrier')
    const stale = precheckOrder({ ...ok, labelStale: true }, { coveredGovs: null })
    expect(stale).toMatchObject({ code: 'label_stale', severity: 'error' })
    expect(issueSentence(stale!, 'Intigo')).toBe('Étiquette périmée : réimprimez-la.')
  })

  it('the fingerprint changes with what the carrier receives, not with noise', () => {
    const a = orderSnapshot(ok)
    expect(orderSnapshot({ ...ok, customerPhone: '+216 90 111 222' })).toBe(a)
    expect(orderSnapshot({ ...ok, shippingAddress: ' 10 RUE de test ' })).toBe(a)
    expect(orderSnapshot({ ...ok, shippingAddress: '11 rue de Test' })).not.toBe(a)
    expect(orderSnapshot({ ...ok, cod: 30 })).not.toBe(a)
  })

  it('every issue has one plain sentence that says what to do', () => {
    const codes = ['cancelled', 'stage', 'sent', 'no_bags', 'phone', 'address', 'zone', 'delegation', 'delegation_mismatch', 'cod', 'changed'] as const
    for (const code of codes) {
      const text = issueSentence({ code, severity: 'error', stage: 'X' }, 'Intigo')
      expect(text.length).toBeGreaterThan(10)
      expect(text).not.toMatch(/api|payload|job/i)
    }
    expect(issueSentence({ code: 'zone', severity: 'error' }, 'Intigo')).toContain('Intigo')
  })
})
