import {
  API_MESSAGES,
  STORED_REASONS,
  type ApiMessageCode,
  type AppLocale,
  type StoredReasonCode,
} from '@afterlead/shared'

type ApiMessageDict = Record<`api.${ApiMessageCode}`, string>
type StoredReasonDict = Record<`reason.${StoredReasonCode}`, string>

function dict(locale: AppLocale): ApiMessageDict {
  const out = {} as ApiMessageDict
  for (const code of Object.keys(API_MESSAGES) as ApiMessageCode[]) {
    out[`api.${code}`] = API_MESSAGES[code][locale]
  }
  return out
}

function reasonDict(locale: AppLocale): StoredReasonDict {
  const out = {} as StoredReasonDict
  for (const code of Object.keys(STORED_REASONS) as StoredReasonCode[]) {
    out[`reason.${code}`] = STORED_REASONS[code][locale]
  }
  return out
}

/** `api.<code>` keys for messages the API returns as codes (catalog in @afterlead/shared). */
export const API_MESSAGES_I18N = { fr: dict('fr'), en: dict('en'), ar: dict('ar') } as const

/** `reason.<code>` keys for system reasons stored on movements / order history (catalog in @afterlead/shared). */
export const STORED_REASONS_I18N = { fr: reasonDict('fr'), en: reasonDict('en'), ar: reasonDict('ar') } as const
