import { positionOf } from './stock-position'

const shelf = { onHand: 0, reserved: 0, location: { code: 'STOCK-GENERAL', heldByUserId: null } }
const bags = { onHand: 0, reserved: 0, location: { code: 'COLIS-PRETS', heldByUserId: null } }
const chez = { onHand: 0, reserved: 0, location: { code: 'CHEZ-AHMED', heldByUserId: 'u1' } }

describe('stock position (one rule everywhere)', () => {
  it('loose units + units inside ready bags are En main and disponible', () => {
    const p = positionOf([{ ...shelf, onHand: 3 }, { ...bags, onHand: 7 }])
    expect(p).toMatchObject({ onHand: 10, inBags: 7, reserved: 0, available: 10, withPacker: 0 })
  })

  it('units with a packer are shown apart: not En main, not disponible', () => {
    const p = positionOf([{ ...chez, onHand: 10 }])
    expect(p).toMatchObject({ onHand: 0, withPacker: 10, available: 0 })
  })

  it('a reserved bag Pack ×2 engages 2 units', () => {
    const p = positionOf([{ ...shelf, onHand: 3 }, { ...bags, onHand: 7 }], { bagEngaged: 2 })
    expect(p).toMatchObject({ onHand: 10, reserved: 2, reservedBags: 2, available: 8 })
  })

  it('disponible is physique − réservé − indisponible (never a Shopify qty)', () => {
    const p = positionOf([{ ...shelf, onHand: 6, reserved: 2, qualityControl: 1, damaged: 1, safetyStock: 2 }])
    expect(p.available).toBe(6 - 2 - 1 - 1 - 2)
  })

  it('loose reservations and bag reservations add up; QC / damaged / safety are not sellable', () => {
    const p = positionOf(
      [{ ...shelf, onHand: 10, reserved: 1, qualityControl: 1, damaged: 2, safetyStock: 1 }, { ...bags, onHand: 5 }],
      { bagEngaged: 2 },
    )
    expect(p.reserved).toBe(3)
    expect(p.available).toBe(15 - 3 - 1 - 2 - 1)
  })

  it('a scanned bag waiting in staging is « en expédition », not « colis prêts »', () => {
    const staging = { onHand: 0, reserved: 0, location: { code: 'STAGING-OUT', heldByUserId: null } }
    // 2 bags ×3 on the shelf (one reserved) + a scanned ×4 order not shipped yet.
    const p = positionOf([{ ...bags, onHand: 6 }, { ...staging, onHand: 4 }], { bagEngaged: 7, bagStaged: 4 })
    expect(p).toMatchObject({ onHand: 10, inBags: 6, inExpedition: 4, reserved: 7, reservedBags: 7, available: 3 })
  })

  it('staged bag units never push « en expédition » past what remains after Colis prêts', () => {
    const p = positionOf([{ ...bags, onHand: 2 }], { bagEngaged: 5, bagStaged: 5 })
    expect(p).toMatchObject({ inBags: 2, inExpedition: 0 })
  })

  it('shop-managed stock (channel mode) ignores bag reservations', () => {
    const p = positionOf([{ ...shelf, onHand: 10, reserved: 1 }], { channelMode: true, bagEngaged: 4 })
    expect(p).toMatchObject({ reserved: 1, reservedBags: 0, available: 9 })
  })
})
