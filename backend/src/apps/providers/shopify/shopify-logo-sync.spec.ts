import { extractThemeLogoUrl } from './shopify-logo-sync.service'

describe('extractThemeLogoUrl', () => {
  it('reads current.logo https URL', () => {
    const raw = JSON.stringify({
      current: { logo: 'https://cdn.shopify.com/s/files/1/logo.png' },
    })
    expect(extractThemeLogoUrl(raw, 'vea.myshopify.com')).toBe(
      'https://cdn.shopify.com/s/files/1/logo.png',
    )
  })

  it('strips Shopify comment prefix and resolves relative path', () => {
    const raw = `/* comment */\n${JSON.stringify({ current: { logo: '/cdn/shop/files/logo.png' } })}`
    expect(extractThemeLogoUrl(raw, 'vea.myshopify.com')).toBe(
      'https://vea.myshopify.com/cdn/shop/files/logo.png',
    )
  })
})
