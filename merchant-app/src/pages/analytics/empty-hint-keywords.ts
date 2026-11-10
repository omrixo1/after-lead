/** Substrings matched (lowercased) against backend empty-state hints to pick a translated message. i18n-ignore-file */
export const COST_PRICE_HINT_KEYWORDS = ['prix de revient', 'cost', 'marge'] as const
export const CARRIER_FEE_HINT_KEYWORDS = ['frais', 'carrier', 'coût'] as const
export const PRESENCE_HINT_KEYWORDS = ['présence', 'presence'] as const

export function matchesHint(lower: string, keywords: readonly string[]): boolean {
  return keywords.some((k) => lower.includes(k))
}
