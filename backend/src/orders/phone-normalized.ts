import { normalizeTnPhone } from '../apps/core/normalized-order'

/** Stored `Order.phoneNormalized`: same as normalizeTnPhone, or null when the number has no digits. */
export function phoneNormalizedOf(raw: string | null | undefined): string | null {
  const normalized = normalizeTnPhone(raw)
  return normalized || null
}

/** 48 h / same-number match: indexed phoneNormalized, with a customerPhone fallback while a row is still null. */
export function samePhoneLookupWhere(phone: string | null | undefined) {
  const phoneNorm = phoneNormalizedOf(phone)
  const phoneLocal8 = (phoneNorm ?? '').replace(/\D/g, '').slice(-8)
  if (!phoneNorm) return { customerPhone: phone ?? '' }
  return {
    OR: [
      { phoneNormalized: phoneNorm },
      {
        phoneNormalized: null,
        OR: [
          ...(phone ? [{ customerPhone: phone }] : []),
          ...(phoneNorm !== phone ? [{ customerPhone: phoneNorm }] : []),
          ...(phoneLocal8.length === 8 ? [{ customerPhone: { endsWith: phoneLocal8 } }] : []),
        ],
      },
    ],
  }
}
