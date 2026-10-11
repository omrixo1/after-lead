import { SECTION_REGISTRY } from '@/registry'
import { str } from '@/lib/props'
import type { Section } from '@/types'

/** Convertit une section `hero` legacy (bloc slide) en `richHero`. */
export function migrateHeroSectionToRichHero(section: Section): Section {
  if (section.type !== 'hero') return section

  const defaults = SECTION_REGISTRY.richHero.defaults
  const slide = section.blocks?.find((b) => b.type === 'slide')
  const sp = isRecord(slide?.props) ? slide.props : {}

  const sub = str(sp.sub)
  const bullets = sub ? [{ text: sub }] : []

  return {
    id: section.id,
    type: 'richHero',
    props: {
      ...defaults,
      ...(isRecord(section.props) ? section.props : {}),
      eyebrow: str(sp.eyebrow) || str(defaults.eyebrow),
      heading: str(sp.heading) || str(defaults.heading),
      highlightPhrase: str(defaults.highlightPhrase),
      ctaLabel: str(sp.ctaLabel) || str(defaults.ctaLabel),
      ctaUrl: str(sp.ctaUrl, str(defaults.ctaUrl, '#')),
      imageUrl: str(sp.backgroundImage),
      showBullets: bullets.length > 0 ? true : Boolean(defaults.showBullets),
      bullets: bullets.length > 0 ? bullets : (defaults.bullets as typeof bullets),
    },
    blocks: [],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}
