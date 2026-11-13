/**
 * Normalise une valeur scannée (douchette / caméra).
 * Accepte : URL http(s)://…/s/{token}, chemin /s/{token}, token brut,
 * tracking Code128, réf commande (#1037).
 * Ne renvoie jamais une URL complète comme clé de lookup DB.
 * Source unique : backend, merchant-app et ops-app.
 */
export type ParsedScanRaw = {
  raw: string
  orderToken: string | null
  manifestToken: string | null
  lotToken: string | null
  /** Tracking, #ref ou id — jamais une URL. */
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
