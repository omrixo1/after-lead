/** Parse / classify Shopify HTTP errors. Never include access tokens. */

const TOKENISH =
  /(?:access[_-]?token|refresh[_-]?token|client[_-]?secret|x-shopify-access-token)\s*[:=]\s*["']?[^\s"',}]+/gi

export function redactShopifySecrets(raw: string): string {
  return raw
    .replace(TOKENISH, '[redacted]')
    .replace(/shpat_[A-Za-z0-9]+/g, '[redacted]')
    .replace(/shprt_[A-Za-z0-9]+/g, '[redacted]')
}

export function parseShopifyErrorBody(raw: string): string {
  const text = redactShopifySecrets(raw.trim())
  if (!text) return ''
  try {
    const json = JSON.parse(text) as {
      errors?: unknown
      error?: unknown
      error_description?: unknown
      message?: unknown
    }
    const parts: string[] = []
    if (typeof json.errors === 'string' && json.errors.trim()) parts.push(json.errors.trim())
    else if (Array.isArray(json.errors)) {
      for (const item of json.errors) {
        if (typeof item === 'string' && item.trim()) parts.push(item.trim())
        else if (item && typeof item === 'object' && 'message' in item) {
          const msg = String((item as { message?: unknown }).message ?? '').trim()
          if (msg) parts.push(msg)
        }
      }
    } else if (json.errors && typeof json.errors === 'object') {
      parts.push(JSON.stringify(json.errors))
    }
    for (const key of ['error', 'error_description', 'message'] as const) {
      const v = json[key]
      if (typeof v === 'string' && v.trim()) parts.push(v.trim())
    }
    return redactShopifySecrets([...new Set(parts)].join('; ') || text.slice(0, 500))
  } catch {
    return text.slice(0, 500)
  }
}

export function classifyShopify403(detail: string): string {
  const hay = detail.toLowerCase()
  if (/ip.?allow|not allowed from|whitelist|allowlist|restricted ip|this ip|ip address/.test(hay)) {
    return 'IP allowlist'
  }
  if (/non-expiring access tokens are no longer accepted/.test(hay)) {
    return 'non-expiring token rejected'
  }
  if (/protected customer|not approved to access|customer data/.test(hay)) {
    return 'protected customer data'
  }
  if (/scope|access denied|permission|unauthorized access|required access/.test(hay)) {
    return 'missing scope'
  }
  return 'forbidden'
}

export function formatShopifyHttpError(args: {
  operation: string
  status: number
  body: string
  requestId?: string | null
}): string {
  const detail = parseShopifyErrorBody(args.body)
  const requestId = args.requestId?.trim()
  const bits = [`Shopify ${args.status}`, args.operation]
  if (args.status === 403) bits.push(classifyShopify403(detail || args.body))
  if (detail) bits.push(detail)
  if (requestId) bits.push(`x-request-id=${requestId}`)
  return bits.join(' · ')
}

export async function readShopifyErrorResponse(
  res: Response,
  operation: string,
): Promise<{ status: number; requestId: string | null; message: string; body: string }> {
  let body = ''
  try {
    if (typeof res.text === 'function') body = await res.text()
    else if (typeof res.json === 'function') body = JSON.stringify(await res.json())
  } catch {
    body = ''
  }
  const requestId = res.headers.get('x-request-id') || res.headers.get('x-requestid')
  return {
    status: res.status,
    requestId,
    body,
    message: formatShopifyHttpError({
      operation,
      status: res.status,
      body,
      requestId,
    }),
  }
}
