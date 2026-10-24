import { searchHelpDocs } from './help-docs'

describe('searchHelpDocs', () => {
  it('trouve la doc transporteur', () => {
    const docs = searchHelpDocs('connecter transporteur')
    expect(docs[0]?.id).toBe('connect-carrier')
  })

  it('renvoie des docs par défaut si aucun match', () => {
    const docs = searchHelpDocs('zzzz-unknown-xyz')
    expect(docs.length).toBeGreaterThan(0)
  })
})
