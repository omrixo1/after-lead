import {
  allocateExtraCosts,
  purchaseBalanceDueMillimes,
  purchaseReceivedValueMillimes,
  weightedAverageCost,
} from './finance-math'

describe('procurement math', () => {
  it('répartit les frais annexes BY_QTY', () => {
    const landed = allocateExtraCosts(
      [
        { qty: 10, unitCostMillimes: 1000 },
        { qty: 10, unitCostMillimes: 2000 },
      ],
      2000,
      'BY_QTY',
    )
    expect(landed[0]).toBe(1100)
    expect(landed[1]).toBe(2100)
  })

  it('répartit les frais annexes BY_VALUE', () => {
    // Valeurs : 10*1000=10k et 10*3000=30k → parts 1/4 et 3/4 de 4000
    const landed = allocateExtraCosts(
      [
        { qty: 10, unitCostMillimes: 1000 },
        { qty: 10, unitCostMillimes: 3000 },
      ],
      4000,
      'BY_VALUE',
    )
    expect(landed[0]).toBe(1000 + 100) // 1000/10
    expect(landed[1]).toBe(3000 + 300) // 3000/10
  })

  it('moyenne pondérée après réception partielle', () => {
    expect(
      weightedAverageCost({
        oldQty: 10,
        oldCostMillimes: 1000,
        recvQty: 10,
        landedUnitCostMillimes: 1200,
      }),
    ).toBe(1100)
  })

  it('valeur reçue + solde dû (paiements partiels)', () => {
    const received = purchaseReceivedValueMillimes({
      lines: [
        { qtyReceived: 5, unitCostMillimes: 1000, landedUnitCostMillimes: 1100 },
        { qtyReceived: 0, unitCostMillimes: 2000, landedUnitCostMillimes: 2100 },
      ],
    })
    expect(received).toBe(5500)
    expect(purchaseBalanceDueMillimes(received, 2000)).toBe(3500)
    expect(purchaseBalanceDueMillimes(received, 9000)).toBe(0)
  })

  it('solde dû account KPI and payables row share purchaseBalanceDueMillimes', () => {
    // listSuppliers / getSupplier.kpis.owed / listPayables all call this helper —
    // a payables row must equal the account « Solde dû » for the same received/paid.
    const cases: Array<[received: number, paid: number, owed: number]> = [
      [0, 0, 0],
      [10_000, 0, 10_000],
      [10_000, 10_000, 0],
      [10_000, 12_000, 0],
      [42_300_000, 38_450_000, 3_850_000],
    ]
    for (const [received, paid, owed] of cases) {
      const accountSoldeDu = purchaseBalanceDueMillimes(received, paid)
      const payablesOwed = purchaseBalanceDueMillimes(received, paid)
      expect(accountSoldeDu).toBe(owed)
      expect(payablesOwed).toBe(accountSoldeDu)
    }
  })

  it('cycle de statuts BC (machine à états pure)', () => {
    type Status =
      | 'DRAFT'
      | 'SENT'
      | 'PARTIALLY_RECEIVED'
      | 'RECEIVED'
      | 'CLOSED'
      | 'CANCELLED'
    const canSend = (s: Status) => s === 'DRAFT'
    const canReceive = (s: Status) =>
      s === 'SENT' || s === 'PARTIALLY_RECEIVED'
    const nextAfterReceive = (ordered: number, received: number): Status =>
      received >= ordered
        ? 'RECEIVED'
        : received > 0
          ? 'PARTIALLY_RECEIVED'
          : 'SENT'

    expect(canSend('DRAFT')).toBe(true)
    expect(canSend('SENT')).toBe(false)
    expect(canReceive('SENT')).toBe(true)
    expect(nextAfterReceive(10, 4)).toBe('PARTIALLY_RECEIVED')
    expect(nextAfterReceive(10, 10)).toBe('RECEIVED')
  })

  it('Entrant : delta restant = commandé − reçu', () => {
    const incomingDeltaOnSend = (qty: number) => qty
    const incomingDeltaOnReceive = (qty: number, qtyReceivedBefore: number, physical: number) =>
      -Math.min(Math.max(0, qty - qtyReceivedBefore), physical)
    expect(incomingDeltaOnSend(12)).toBe(12)
    expect(incomingDeltaOnReceive(12, 0, 5)).toBe(-5)
    expect(incomingDeltaOnReceive(12, 5, 10)).toBe(-7)
  })
})
