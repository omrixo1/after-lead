import { API_MESSAGES, type ApiMessageCode, type AppLocale } from '@afterlead/shared'

type ApiMessageDict = Record<`api.${ApiMessageCode}`, string>

function dict(locale: AppLocale): ApiMessageDict {
  const out = {} as ApiMessageDict
  for (const code of Object.keys(API_MESSAGES) as ApiMessageCode[]) {
    out[`api.${code}`] = API_MESSAGES[code][locale]
  }
  return out
}

/** `api.<code>` keys for messages the API returns as codes (catalog in @afterlead/shared). */
export const API_MESSAGES_I18N = { fr: dict('fr'), en: dict('en'), ar: dict('ar') } as const
