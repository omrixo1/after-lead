import { pickWorkspaceLogo } from './workspace-logo'

describe('pickWorkspaceLogo', () => {
  it('skips a myshopify homepage stored as tenant logo', () => {
    expect(
      pickWorkspaceLogo({
        companyLogo: null,
        tenantLogoUrl: 'https://rdyxjm-b0.myshopify.com/',
        appearanceLogo: null,
      }),
    ).toBeNull()
  })

  it('keeps a CDN image', () => {
    expect(
      pickWorkspaceLogo({
        tenantLogoUrl: 'https://cdn.shopify.com/s/files/1/logo.png',
      }),
    ).toBe('https://cdn.shopify.com/s/files/1/logo.png')
  })
})
