import { bool } from '@/lib/props'

/** Section masquée — absente du canvas éditeur et de la vitrine publiée. */
export function isSectionEditorHidden(props: Record<string, unknown>): boolean {
  return bool(props.editorHidden, false)
}
