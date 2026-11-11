import { HttpException } from '@nestjs/common'
import {
  formatApiText,
  isApiMessageCode,
  pickApiLocale,
  type ApiMessageCode,
  type ApiMessageParams,
  type ApiText,
  type AppLocale,
} from '@afterlead/shared'

export type { ApiText }

export type ApiMessageFields = {
  message: string
  messageCode: ApiMessageCode
  messageParams?: ApiMessageParams
}

/** `message` (FR default) + `messageCode`/`messageParams` for the app to translate. */
export function apiMessage(code: ApiMessageCode, params?: ApiMessageParams): ApiMessageFields {
  return {
    message: formatApiText({ code, params }, 'fr'),
    messageCode: code,
    ...(params ? { messageParams: params } : {}),
  }
}

export type ApiReasonFields = {
  reason: string
  reasonCode?: ApiMessageCode
  reasonParams?: ApiMessageParams
}

/** Same as `apiMessage` for row-level `reason` fields (imports, bulk results). */
export function apiReason(code: ApiMessageCode, params?: ApiMessageParams): ApiReasonFields {
  const { message, messageCode, messageParams } = apiMessage(code, params)
  return { reason: message, reasonCode: messageCode, ...(messageParams ? { reasonParams: messageParams } : {}) }
}

/** Row-level reason from a caught error: its message code when it has one, else its text. */
export function apiReasonFromError(err: unknown): ApiReasonFields {
  const body = err instanceof HttpException ? err.getResponse() : null
  if (body && typeof body === 'object') {
    const { messageCode, messageParams } = body as { messageCode?: unknown; messageParams?: ApiMessageParams }
    if (isApiMessageCode(messageCode)) return apiReason(messageCode, messageParams)
  }
  return err instanceof Error && err.message ? { reason: err.message } : apiReason('common.unknownError')
}

/** Empty-state hints: `emptyHintCodes` for the app + FR `emptyHints` for older clients. */
export function apiHints(codes: readonly ApiMessageCode[]): { emptyHints: string[]; emptyHintCodes: ApiText[] } {
  const emptyHintCodes = codes.map((code) => ({ code }))
  return { emptyHints: emptyHintCodes.map((text) => formatApiText(text, 'fr')), emptyHintCodes }
}

/** `<field>` (FR) + `<field>Text` (code + params) for translatable fields of status payloads (alerts, checks). */
export function obsText<F extends string>(
  field: F,
  code: ApiMessageCode,
  params?: ApiMessageParams,
): Record<F, string> & Record<`${F}Text`, ApiText> {
  const text: ApiText = params ? { code, params } : { code }
  return { [field]: formatApiText(text, 'fr'), [`${field}Text`]: text } as Record<F, string> &
    Record<`${F}Text`, ApiText>
}

export function joinApiTexts(parts: readonly ApiText[], locale: AppLocale): string {
  return parts.map((part) => formatApiText(part, locale)).join(' — ')
}

export function requestLocale(req: { headers?: Record<string, unknown>; query?: Record<string, unknown> }): AppLocale {
  const q = typeof req.query?.locale === 'string' ? req.query.locale : ''
  return pickApiLocale(q || String(req.headers?.['accept-language'] ?? ''))
}

type Localizable = {
  message?: unknown
  messageCode?: unknown
  messageParams?: unknown
  guidance?: { title?: unknown; detail?: unknown; titleParts?: unknown; detailPart?: unknown } | null
}

/** Rewrites `message` and `guidance.title/detail` of a response in `locale` from their codes. */
export function localizeApiResponse<T>(value: T, locale: AppLocale): T {
  if (locale === 'fr' || !value || typeof value !== 'object') return value
  const body = value as Localizable
  if (isApiMessageCode(body.messageCode)) {
    body.message = formatApiText(
      { code: body.messageCode, params: (body.messageParams as ApiMessageParams | undefined) ?? undefined },
      locale,
    )
  }
  const guidance = body.guidance
  if (guidance && typeof guidance === 'object') {
    if (Array.isArray(guidance.titleParts) && guidance.titleParts.length) {
      guidance.title = joinApiTexts(guidance.titleParts as ApiText[], locale)
    }
    const detailPart = guidance.detailPart as ApiText | null | undefined
    if (detailPart && isApiMessageCode(detailPart.code)) guidance.detail = formatApiText(detailPart, locale)
  }
  return value
}
