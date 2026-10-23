/**
 * Contrat : source `pos` autorise PAID avec montant + référence,
 * sans exiger OWNER/ADMIN (exception à la garde COD classique).
 */
describe('POS PAID guard contract', () => {
  function assertCodCollection(
    to: string,
    ctx: {
      source: string
      actorRole?: string | null
      codCollection?: { amount: number; reference: string }
    },
  ) {
    if (to !== 'PAID') return
    if (ctx.source === 'pos') {
      const amount = ctx.codCollection?.amount
      const reference = ctx.codCollection?.reference?.trim()
      if (amount == null || !Number.isFinite(amount) || amount < 0 || !reference) {
        throw new Error('Encaissement POS : montant et numéro de vente requis.')
      }
      return
    }
    if (['shipping', 'scan', 'courier', 'system', 'undo'].includes(ctx.source)) return
    const isManager = ctx.actorRole === 'OWNER' || ctx.actorRole === 'TENANT_ADMIN'
    const amount = ctx.codCollection?.amount
    const reference = ctx.codCollection?.reference?.trim()
    if (!isManager || amount == null || !Number.isFinite(amount) || amount <= 0 || !reference) {
      throw new Error('COD guard')
    }
  }

  it('autorise PAID depuis pos avec AGENT + ref vente', () => {
    expect(() =>
      assertCodCollection('PAID', {
        source: 'pos',
        actorRole: 'AGENT',
        codCollection: { amount: 42.5, reference: 'POS-20261023-0001' },
      }),
    ).not.toThrow()
  })

  it('refuse PAID pos sans référence', () => {
    expect(() =>
      assertCodCollection('PAID', {
        source: 'pos',
        actorRole: 'AGENT',
        codCollection: { amount: 10, reference: '  ' },
      }),
    ).toThrow(/POS/)
  })

  it('refuse PAID table pour AGENT sans être manager', () => {
    expect(() =>
      assertCodCollection('PAID', {
        source: 'table',
        actorRole: 'AGENT',
        codCollection: { amount: 10, reference: 'X' },
      }),
    ).toThrow(/COD/)
  })
})
