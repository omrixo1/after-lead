import { parseScanCode } from '@afterlead/shared'

/**
 * Normalise une valeur scannée (douchette / caméra).
 * Accepte : URL http(s)://…/s/{token}[?v=N], chemin /s/{token}, token brut,
 * tracking Code128, réf commande (#1037).
 * Ne renvoie jamais une URL complète comme clé de lookup DB.
 * Lecture partagée avec le front : voir `parseScanCode` (@afterlead/shared).
 */
export type ParsedScanRaw = {
  raw: string
  orderToken: string | null
  manifestToken: string | null
  lotToken: string | null
  /** Tracking, #ref ou id — jamais une URL. */
  lookup: string | null
  /** Version d'étiquette lue dans le QR (`?v=N`), null si absente. */
  version: number | null
  /** Lien / QR (même d'un autre hôte) : sert à afficher un message « code non reconnu » plutôt qu'un lookup. */
  isLink: boolean
}

export function parseScanRaw(input: string): ParsedScanRaw {
  const code = parseScanCode(input)
  const base = { raw: input.trim(), orderToken: null, manifestToken: null, lotToken: null, lookup: null, version: null, isLink: false }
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
