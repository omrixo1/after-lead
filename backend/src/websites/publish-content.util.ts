import type { Prisma } from '@prisma/client'

import { normalizeStoredPageContent } from './page-content.util'

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function isSectionEditorHidden(section: unknown): boolean {
  if (!isRecord(section)) return false
  const props = section.props
  if (!isRecord(props)) return false
  return props.editorHidden === true
}

/** `hero` + slide → `richHero` (aligné sur le builder). */
function migrateHeroSection(section: Record<string, unknown>): Record<string, unknown> {
  if (section.type !== 'hero') return section

  const blocks = Array.isArray(section.blocks) ? section.blocks : []
  const slide = blocks.find(
    (b) => isRecord(b) && b.type === 'slide',
  ) as Record<string, unknown> | undefined
  const sp = isRecord(slide?.props) ? slide.props : {}
  const sub = str(sp.sub)
  const bullets = sub ? [{ text: sub }] : []

  const prevProps = isRecord(section.props) ? section.props : {}

  return {
    ...section,
    type: 'richHero',
    blocks: [],
    props: {
      ...prevProps,
      eyebrow: str(sp.eyebrow, 'Paiement à la livraison · Tunisie'),
      heading: str(sp.heading, 'Commandez en ligne, payez à la réception'),
      highlightPhrase: 'payez à la réception',
      ctaLabel: str(sp.ctaLabel, 'Commander maintenant'),
      ctaUrl: '#',
      imageUrl: str(sp.backgroundImage),
      showBullets: bullets.length > 0,
      bullets: bullets.length > 0 ? bullets : [
        { text: 'Livraison rapide partout en Tunisie' },
        { text: 'Pas de paiement en ligne — zéro risque' },
      ],
    },
  }
}

function sanitizeSectionForPublish(section: unknown): Record<string, unknown> | null {
  if (!isRecord(section)) return null
  if (isSectionEditorHidden(section)) return null
  return migrateHeroSection(section)
}

/** Contenu publié : sans sections masquées, sans type `hero` legacy. */
export function preparePublishedPageContent(
  draft: Prisma.JsonValue,
): Prisma.InputJsonValue {
  const { sections } = normalizeStoredPageContent(draft)
  const published = sections
    .map((section) => sanitizeSectionForPublish(section))
    .filter((section): section is Record<string, unknown> => section != null)

  return { sections: published } as Prisma.InputJsonValue
}
