import { formatApiText, isApiMessageCode, type AppLocale } from '@afterlead/shared'

/** Translatable API text (catalog code + params) sent next to a FR string. */
export type ApiTextRef = { code: string; params?: Record<string, string | number> }

/** `text` in `locale` when its code is known to this build, else the API's FR `fallback`. */
export function apiTextOr(text: ApiTextRef | null | undefined, fallback: string, locale: AppLocale): string {
  return text && isApiMessageCode(text.code) ? formatApiText({ code: text.code, params: text.params }, locale) : fallback
}
