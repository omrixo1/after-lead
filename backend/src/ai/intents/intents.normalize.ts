/** Normalize user text for intent matching (FR/EN/AR + Darija Latin). */

const ARABIC_DIACRITICS =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g

const DARIJA_DIGITS: Array<[RegExp, string]> = [
  [/7/g, 'h'],
  [/9/g, 'q'],
  [/3/g, 'a'],
  [/2/g, "'"],
  [/5/g, 'kh'],
  [/8/g, 'gh'],
]

export function stripAccents(input: string): string {
  return input.normalize('NFD').replace(/\p{M}/gu, '')
}

export function normalizeArabicLetters(input: string): string {
  return input
    .replace(ARABIC_DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
}

export function normalizeDarijaLatin(input: string): string {
  let s = input.toLowerCase()
  for (const [re, rep] of DARIJA_DIGITS) s = s.replace(re, rep)
  s = s.replace(/ch/g, 'sh')
  return s
}

export function normalizeIntentText(input: string): {
  normalized: string
  tokens: string[]
} {
  let s = (input ?? '').trim().toLowerCase()
  s = stripAccents(s)
  s = normalizeArabicLetters(s)
  s = normalizeDarijaLatin(s)
  s = s.replace(/[^\p{L}\p{N}\s'@_-]+/gu, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  const tokens = s ? s.split(' ').filter(Boolean) : []
  return { normalized: s, tokens }
}
