import { canonicalIdeaDumpAssetPath } from '@/lib/idea-dump-authenticated-media'

const ASSET_ID_RE =
  /\/idea-dump\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/content/i

/** Extrait l’id asset ERP depuis un `src` d’image (chemin API ou URL absolue). */
export function extractIdeaDumpAssetId(src: string | null | undefined): string | null {
  if (!src) return null
  const path = canonicalIdeaDumpAssetPath(src)
  const match = ASSET_ID_RE.exec(path)
  return match?.[1] ?? null
}
