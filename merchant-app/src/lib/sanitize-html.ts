const ALLOWED = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'ul',
  'ol',
  'li',
  'a',
  'h1',
  'h2',
  'h3',
  'h4',
  'span',
  'div',
  'blockquote',
])

function escapeText(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function decodeBasic(s: string) {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
}

function safeHref(raw: string | null): string | null {
  if (!raw) return null
  const href = raw.trim()
  if (/^(https?:|mailto:)/i.test(href)) return href
  return null
}

function sanitizeWithDom(raw: string): string {
  const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, 'text/html')
  const root = doc.body.firstElementChild
  if (!root) return ''
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeText(node.textContent ?? '')
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (tag === 'script' || tag === 'style' || tag === 'iframe') return ''
    const inner = [...el.childNodes].map(walk).join('')
    if (!ALLOWED.has(tag)) return inner
    if (tag === 'br') return '<br>'
    if (tag === 'a') {
      const href = safeHref(el.getAttribute('href'))
      return href ? `<a href="${escapeText(href)}" rel="noreferrer">${inner}</a>` : inner
    }
    return `<${tag}>${inner}</${tag}>`
  }
  return [...root.childNodes].map(walk).join('')
}

/** Node / vitest without DOMParser: drop scripts, keep allowlisted tags. */
function sanitizeWithoutDom(raw: string): string {
  let s = raw.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
  s = s.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (full, tag: string, attrs: string) => {
    const name = tag.toLowerCase()
    const closing = full.startsWith('</')
    if (!ALLOWED.has(name)) return ''
    if (name === 'br') return '<br>'
    if (name === 'a' && !closing) {
      const m = attrs.match(/href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i)
      const href = safeHref(m?.[2] ?? m?.[3] ?? m?.[4] ?? null)
      return href ? `<a href="${escapeText(href)}" rel="noreferrer">` : ''
    }
    return closing ? `</${name}>` : `<${name}>`
  })
  return s
}

/** Shopify product HTML → safe formatted markup. Scripts and unknown tags are dropped. */
export function sanitizeProductHtml(input: string | null | undefined): string {
  const raw = String(input ?? '')
  if (!raw.trim()) return ''
  if (typeof DOMParser === 'undefined') return sanitizeWithoutDom(raw)
  return sanitizeWithDom(raw)
}

export function looksLikeHtml(input: string | null | undefined): boolean {
  return /<[a-z][\s\S]*>/i.test(String(input ?? ''))
}

export function productHtmlToPlain(input: string | null | undefined): string {
  return decodeBasic(String(input ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}
