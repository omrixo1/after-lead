import { groupContentFields } from '@/lib/inspector-field-groups'
import type { FieldSchema } from '@/types'

/** Panneau accordéon contenant un champ contenu. */
export function inspectorPanelForField(
  fieldKey: string,
  contentFields: FieldSchema[],
): string {
  const grouped = groupContentFields(contentFields)
  for (const key of grouped.main.map((f) => f.key)) {
    if (key === fieldKey) return 'content'
  }
  for (const key of grouped.lists.map((f) => f.key)) {
    if (key === fieldKey) return 'lists'
  }
  for (const key of grouped.cta.map((f) => f.key)) {
    if (key === fieldKey) return 'cta'
  }
  for (const key of grouped.media.map((f) => f.key)) {
    if (key === fieldKey) return 'media'
  }
  if (fieldKey.startsWith('appearance')) return 'appearance'
  if (fieldKey.startsWith('layout') || fieldKey === 'sectionAnchorId') return 'layout'
  return 'content'
}
