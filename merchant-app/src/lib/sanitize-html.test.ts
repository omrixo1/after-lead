import { describe, expect, it } from 'vitest'

import { looksLikeHtml, sanitizeProductHtml } from './sanitize-html'

describe('sanitizeProductHtml', () => {
  it('keeps Shopify formatting and drops scripts', () => {
    const html = sanitizeProductHtml('<p>Duo <strong>Gélules</strong></p><script>alert(1)</script>')
    expect(html).toContain('<p>')
    expect(html).toContain('<strong>Gélules</strong>')
    expect(html).not.toContain('script')
    expect(html).not.toContain('alert')
  })

  it('detects HTML so the editor never shows raw tags as the source of truth', () => {
    expect(looksLikeHtml('<p>Hello</p>')).toBe(true)
    expect(looksLikeHtml('Hello')).toBe(false)
  })
})
