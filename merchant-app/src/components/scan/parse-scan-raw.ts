import { parseScanCode } from '@afterlead/shared'
import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'

/**
 * Même lecture que le backend (`parseScanRaw`) : `parseScanCode` de @afterlead/shared — affichage Réf / dédup.
 */
export type ParsedScanRaw = {
  raw: string
  orderToken: string | null
  manifestToken: string | null
  lotToken: string | null
  lookup: string | null
  /** Version d'étiquette lue dans le QR (`?v=N`). */
  version: number | null
  /** Lien / QR (de n'importe quel hôte), même sans token reconnu. */
  isLink: boolean
}

export function parseScanRaw(input: string): ParsedScanRaw {
  const code = parseScanCode(input)
  const base: ParsedScanRaw = {
    raw: input.trim(),
    orderToken: null,
    manifestToken: null,
    lotToken: null,
    lookup: null,
    version: null,
    isLink: false,
  }
  if (code.kind === 'empty') return base
  if (code.kind === 'text') return { ...base, lookup: code.lookup }
  return {
    ...base,
    isLink: true,
    version: code.version,
    orderToken: code.tokenKind === 'order' ? code.token : null,
    manifestToken: code.tokenKind === 'manifest' ? code.token : null,
    lotToken: code.tokenKind === 'lot' ? code.token : null,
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
