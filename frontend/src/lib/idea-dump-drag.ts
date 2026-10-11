export const IDEA_DUMP_NOTE_DRAG_MIME = 'application/x-erp-idea-dump-note'

export function setIdeaDumpNoteDragData(
  dataTransfer: DataTransfer,
  noteId: string,
  label: string,
) {
  dataTransfer.clearData()
  dataTransfer.setData(IDEA_DUMP_NOTE_DRAG_MIME, noteId)
  dataTransfer.setData('text/plain', label)
  dataTransfer.effectAllowed = 'move'
}

export function getIdeaDumpNoteDragId(dataTransfer: DataTransfer | null): string | null {
  if (!dataTransfer) return null
  const id = dataTransfer.getData(IDEA_DUMP_NOTE_DRAG_MIME)
  return id || null
}

export function isIdeaDumpNoteDrag(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false
  return dataTransfer.types.includes(IDEA_DUMP_NOTE_DRAG_MIME)
}
