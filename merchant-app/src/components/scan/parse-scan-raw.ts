import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'

/**
 * Même logique que backend/src/scan/parse-scan-raw.ts — affichage Réf / dédup.
 */
export type ParsedScanRaw = {
  raw: string
  orderToken: string | null
  manifestToken: string | null
  lotToken: string | null
  lookup: string | null
}

const TOKEN_RE =
  /(?:https?:\/\/[^\s/]+)?\/s\/((?:m_|l_)[A-Za-z0-9_-]{12,}|[A-Za-z0-9_-]{16,})/i

export function parseScanRaw(input: string): ParsedScanRaw {
  const raw = input.trim()
  if (!raw) {
    return { raw, orderToken: null, manifestToken: null, lotToken: null, lookup: null }
  }

  const urlMatch = raw.match(TOKEN_RE)
  if (urlMatch?.[1]) {
    const t = urlMatch[1]
    if (t.startsWith('m_')) {
      return { raw, orderToken: null, manifestToken: t, lotToken: null, lookup: null }
    }
    if (t.startsWith('l_')) {
      return { raw, orderToken: null, manifestToken: null, lotToken: t, lookup: null }
    }
    return { raw, orderToken: t, manifestToken: null, lotToken: null, lookup: null }
  }

  if (raw.startsWith('m_') && raw.length >= 16 && /^m_[A-Za-z0-9_-]+$/.test(raw)) {
    return { raw, orderToken: null, manifestToken: raw, lotToken: null, lookup: null }
  }

  if (raw.startsWith('l_') && raw.length >= 16 && /^l_[A-Za-z0-9_-]+$/.test(raw)) {
    return { raw, orderToken: null, manifestToken: null, lotToken: raw, lookup: null }
  }

  // Token QR brut = base64url ~32 car. (randomBytes(24)). Un tracking AL… (~20) reste en lookup.
  if (/^[A-Za-z0-9_-]{28,}$/.test(raw)) {
    return { raw, orderToken: raw, manifestToken: null, lotToken: null, lookup: null }
  }

  if (/^https?:\/\//i.test(raw) || raw.includes('/s/')) {
    return { raw, orderToken: null, manifestToken: null, lotToken: null, lookup: null }
  }

  const cleaned = raw.replace(/^#+/, '').trim()
  return {
    raw,
    orderToken: null,
    manifestToken: null,
    lotToken: null,
    lookup: cleaned || null,
  }
}

/** Libellé colonne Réf : jamais une URL. */
export function scanRowRefLabel(row: {
  externalNumber?: string | null
  raw?: string
}): string {
  const ext = row.externalNumber?.trim()
  if (ext) return ext.startsWith('#') ? ext : `#${ext}`
  const parsed = parseScanRaw(row.raw ?? '')
  if (parsed.lookup) {
    return parsed.lookup.match(/^[A-Za-z]/) ? parsed.lookup : `#${parsed.lookup}`
  }
  return '—'
}

export function userFacingScanError(err: unknown): string {
  const tr = (key: MessageKey) => translate(getAppLocale(), key)
  const msg = err instanceof Error ? err.message : String(err ?? '')
  if (/timeout|délai|ne répond|AbortError|Failed to fetch|NetworkError|réseau/i.test(msg)) {
    return tr('scanUi.err.serverDown')
  }
  if (/session|401|unauthorized|jeton/i.test(msg)) {
    return tr('scanUi.err.sessionExpired')
  }
  // Ne jamais remonter les hints techniques (npm run, chemins) dans l’UI.
  if (/npm run|start:dev|backend\/|VITE_|proxy/i.test(msg)) {
    return tr('scanUi.err.serverDown')
  }
  const cleaned = msg.replace(/AL[0-9A-Za-z]+/g, '').replace(/\s+/g, ' ').trim()
  return cleaned || tr('scanUi.err.scanFailed')
}
