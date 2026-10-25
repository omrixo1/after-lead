import { normalizeIntentText } from './intents.normalize'

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const max = 96
  if (a.length > max) a = a.slice(0, max)
  if (b.length > max) b = b.slice(0, max)
  const m = b.length
  let prev = new Array<number>(m + 1)
  let curr = new Array<number>(m + 1)
  for (let j = 0; j <= m; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    const ca = a.charCodeAt(i - 1)
    for (let j = 1; j <= m; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
    }
    ;[prev, curr] = [curr, prev]
  }
  return prev[m]
}

function sequenceRatio(a: string, b: string): number {
  if (!a && !b) return 1
  if (!a || !b) return 0
  const dist = levenshtein(a, b)
  return 1 - dist / Math.max(a.length, b.length)
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1
  if (!a.length || !b.length) return 0
  const setB = new Set(b)
  let inter = 0
  const union = new Set(a)
  for (const t of a) if (setB.has(t)) inter++
  for (const t of b) union.add(t)
  return inter / union.size
}

function keywordCoverage(queryTokens: string[], patternTokens: string[]): number {
  if (!patternTokens.length) return 0
  let hit = 0
  const q = new Set(queryTokens)
  for (const t of patternTokens) if (q.has(t)) hit++
  return hit / patternTokens.length
}

/** Score 0..1 between normalized query and a single pattern string. */
export function scorePattern(normalizedQuery: string, pattern: string): number {
  const q = normalizeIntentText(normalizedQuery)
  const p = normalizeIntentText(pattern)
  if (!q.normalized || !p.normalized) return 0

  if (q.normalized === p.normalized) return 1

  let sub = 0
  if (q.normalized.includes(p.normalized) || p.normalized.includes(q.normalized)) {
    const shorter = Math.min(q.normalized.length, p.normalized.length)
    const longer = Math.max(q.normalized.length, p.normalized.length)
    sub = 0.72 + 0.28 * (shorter / longer)
  }

  const seq = sequenceRatio(q.normalized, p.normalized)
  const jac = jaccard(q.tokens, p.tokens)
  const cov = keywordCoverage(q.tokens, p.tokens)

  const blended = 0.35 * seq + 0.25 * jac + 0.4 * cov
  return Math.min(1, Math.max(sub, blended))
}

export function bestScoreAgainstPatterns(
  query: string,
  patterns: string[],
): { score: number; pattern: string } {
  const { normalized } = normalizeIntentText(query)
  let best = { score: 0, pattern: '' }
  for (const pattern of patterns) {
    const score = scorePattern(normalized, pattern)
    if (score > best.score) best = { score, pattern }
  }
  return best
}
