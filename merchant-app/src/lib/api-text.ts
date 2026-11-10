import {
  isApiMessageCode,
  localizeApiParams,
  type ApiMessageParams,
  type ApiText,
  type AppLocale,
} from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

export type ApiMessageSource = {
  message?: string | null
  messageCode?: string | null
  messageParams?: ApiMessageParams | null
}

export function apiTextLabel(text: ApiText, locale: AppLocale, t: Translate): string {
  return t(`api.${text.code}`, localizeApiParams(text.params, locale))
}

/** Translated API message from its code; falls back to the server `message`. */
export function apiMessageText(
  res: ApiMessageSource | null | undefined,
  locale: AppLocale,
  t: Translate,
  fallback = '',
): string {
  if (!res) return fallback
  if (isApiMessageCode(res.messageCode)) {
    return apiTextLabel({ code: res.messageCode, params: res.messageParams ?? undefined }, locale, t)
  }
  return res.message || fallback
}

export type ApiGuidance = {
  title: string
  detail: string | null
  titleParts?: ApiText[]
  detailPart?: ApiText | null
}

export function guidanceText(g: ApiGuidance, locale: AppLocale, t: Translate): { title: string; detail: string | null } {
  const parts = (g.titleParts ?? []).filter((p) => isApiMessageCode(p.code))
  const title = parts.length ? parts.map((p) => apiTextLabel(p, locale, t)).join(' — ') : g.title
  const detail =
    g.detailPart && isApiMessageCode(g.detailPart.code) ? apiTextLabel(g.detailPart, locale, t) : g.detail
  return { title, detail }
}
