import { usableLogoUrl } from '@afterlead/shared'

import { requireStoredLogoUrl, resolveStoredLogoUrl } from '../../../tenant/logo-url'

describe('logo URL validation', () => {
  it('rejects a Shopify shop homepage URL', async () => {
    expect(usableLogoUrl('https://rdyxjm-b0.myshopify.com/')).toBeNull()
    expect(await resolveStoredLogoUrl('https://rdyxjm-b0.myshopify.com/')).toBeNull()
    await expect(requireStoredLogoUrl('https://rdyxjm-b0.myshopify.com/')).rejects.toThrow(/image HTTPS/)
  })

  it('accepts a Shopify CDN image URL and a data URL', async () => {
    const cdn = 'https://cdn.shopify.com/s/files/1/0123/logo.png'
    expect(usableLogoUrl(cdn)).toBe(cdn)
    expect(await resolveStoredLogoUrl(cdn)).toBe(cdn)
    expect(await requireStoredLogoUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc')
  })

  it('rejects http and non-image https pages', async () => {
    expect(usableLogoUrl('http://cdn.shopify.com/s/files/1/logo.png')).toBeNull()
    const fetchImpl = (async () =>
      ({
        ok: true,
        headers: { get: () => 'text/html; charset=utf-8' },
      }) as unknown as Response) as typeof fetch
    expect(await resolveStoredLogoUrl('https://example.com/about', fetchImpl)).toBeNull()
    await expect(requireStoredLogoUrl('https://example.com/about', fetchImpl)).rejects.toThrow(/image HTTPS/)
  })
})
