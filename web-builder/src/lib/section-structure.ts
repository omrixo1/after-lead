import type { Section } from '@/types'

export type TemplateSectionZones = {
  header: Section | null
  template: Section[]
  footer: Section | null
}

export function partitionTemplateSections(sections: Section[]): TemplateSectionZones {
  const header = sections.find((s) => s.type === 'header') ?? null
  const footer = sections.find((s) => s.type === 'footer') ?? null
  const template = sections.filter((s) => s.type !== 'header' && s.type !== 'footer')
  return { header, template, footer }
}

export function templateSectionIndex(sections: Section[], sectionId: string): number {
  return sections.findIndex((s) => s.id === sectionId)
}
