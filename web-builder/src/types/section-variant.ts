/** Bloc sans id — copié à l’insertion avec de nouveaux IDs. */
export type SectionVariantBlock = {
  type: string
  props: Record<string, unknown>
}

/** Preset de props pour un type de section existant (pas un nouveau type registre). */
export type SectionVariant = {
  id: string
  sectionType: string
  label: string
  thumbnail: string
  props: Record<string, unknown>
  blocks?: SectionVariantBlock[]
  scope: 'builtin' | 'tenant'
  tenantId?: string
}

export const SECTION_TYPES_WITH_VARIANTS = [
  'richHero',
  'trustBar',
  'featuredProducts',
  'comparisonTable',
  'testimonials',
  'faq',
] as const

export type SectionVariantSectionType = (typeof SECTION_TYPES_WITH_VARIANTS)[number]

export function isSectionVariantType(type: string): type is SectionVariantSectionType {
  return (SECTION_TYPES_WITH_VARIANTS as readonly string[]).includes(type)
}
