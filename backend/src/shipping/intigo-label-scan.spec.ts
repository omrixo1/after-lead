import { intigoNidScan } from './intigo-label-scan'

describe('intigoNidScan', () => {
  it('accepts the Intigo NID and refuses an After Lead label code', () => {
    expect(intigoNidScan('intigo', 'NID-7788', 'nid-7788')).toBe('accept')
    expect(intigoNidScan('intigo', 'NID-7788', 'AL1058A')).toBe('need_nid')
    expect(intigoNidScan('intigo', 'AL20261209M7F15815', 'AL20261209M7F15815')).toBe('need_nid')
    expect(intigoNidScan('internal', 'AL1058A', 'AL1058A')).toBe('other')
  })
})
