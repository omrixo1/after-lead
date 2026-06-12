/** Aligné sur backend/src/storefront-checkout/tunisian-phone.util.ts */
const TN_LOCAL_PHONE = /^[2459]\d{7}$/

export function tunisianPhoneLocalDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return null

  let local = digits
  if (local.startsWith('00216')) local = local.slice(5)
  else if (local.startsWith('216') && local.length >= 11) local = local.slice(3)
  else if (local.length === 11 && local.startsWith('216')) local = local.slice(3)

  if (local.length !== 8) return null
  return TN_LOCAL_PHONE.test(local) ? local : null
}

export function isValidTunisianPhone(raw: string): boolean {
  return tunisianPhoneLocalDigits(raw) != null
}
