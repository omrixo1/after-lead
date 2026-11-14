import { isApiMessageCode, type ApiMessageParams } from '@afterlead/shared'

import { ApiError } from '@/lib/api'
import { apiMessageText } from '@/lib/api-text'
import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'

type ErrorBody = { message?: unknown; messageCode?: unknown; messageParams?: unknown }

function parseJsonBody(text: string): ErrorBody | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? (parsed as ErrorBody) : null
  } catch {
    return null
  }
}

/**
 * Readable error for a failed blob download (PDF): the coded API message in the UI language
 * (e.g. “Printing is temporarily unavailable, please retry”), never raw JSON or HTML.
 */
export async function pdfResponseError(res: Response): Promise<Error> {
  const locale = getAppLocale()
  const t = (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars)
  const text = await res.text().catch(() => '')
  const body = parseJsonBody(text)
  if (body) {
    const message = Array.isArray(body.message) ? body.message.join(' ') : body.message
    const translated = apiMessageText(
      {
        message: typeof message === 'string' ? message : null,
        messageCode: isApiMessageCode(body.messageCode) ? body.messageCode : null,
        messageParams: (body.messageParams as ApiMessageParams | undefined) ?? null,
      },
      locale,
      t,
    )
    if (translated) {
      const code = typeof (body as { code?: unknown }).code === 'string' ? (body as { code: string }).code : undefined
      return new ApiError(res.status, translated, body, { code })
    }
  }
  const plain = text.trim()
  if (plain && !plain.startsWith('<') && !plain.startsWith('{') && plain.length < 300) return new Error(plain)
  return new Error(t('shippingUi.print.downloadFailed', { status: res.status }))
}
