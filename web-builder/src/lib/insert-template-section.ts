import type { Section } from '@/types'

/** Index d’insertion dans `sections[]` pour une position dans la zone « Modèle ». */
export function templateInsertIndex(sections: Section[], templateIndex: number): number {
  const headerIdx = sections.findIndex((s) => s.type === 'header')
  const footerIdx = sections.findIndex((s) => s.type === 'footer')
  const templateStart = headerIdx >= 0 ? headerIdx + 1 : 0
  const templateEnd = footerIdx >= 0 ? footerIdx : sections.length
  const clamped = Math.max(0, Math.min(templateIndex, templateEnd - templateStart))
  return templateStart + clamped
}
