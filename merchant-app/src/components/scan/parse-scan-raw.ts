import { parseScanRaw, type ParsedScanRaw } from '@afterlead/shared'
import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'

export { parseScanRaw, type ParsedScanRaw }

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
