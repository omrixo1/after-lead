// i18n-ignore-file — grammar helper only; no user-visible copy.

/**
 * French « de » / « d' » before a proper name.
 * Vowels (incl. accented) and h (silent-h elision) → « d'Ahmed »; else « de Marie ».
 */
export function frenchDe(name: string): string {
  const n = name.trim()
  if (!n) return 'de'
  const first =
    n
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .charAt(0)
      .toLowerCase() || ''
  if (/[aeiouyh]/.test(first)) return `d'${n}`
  return `de ${n}`
}
