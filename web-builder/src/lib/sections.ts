import type { SectionType } from '@/registry'

export function isFixedSectionType(type: string): boolean {
  return type === 'header' || type === 'footer'
}

export function isAddableSectionType(type: SectionType): boolean {
  return !isFixedSectionType(type)
}
