import type { SectionVariant } from '@/types/section-variant'

import builtinData from '../../../backend/src/storefront-catalog/section-variants/builtin-variants.json'

const BUILTIN_VARIANTS = builtinData as SectionVariant[]

export function listBuiltinSectionVariants(sectionType: string): SectionVariant[] {
  return BUILTIN_VARIANTS.filter((v) => v.sectionType === sectionType)
}

export function getBuiltinSectionVariant(id: string): SectionVariant | undefined {
  return BUILTIN_VARIANTS.find((v) => v.id === id)
}
