export const DRIVE_FILE_DRAG_MIME = 'application/x-erp-drive-file'

export function setDriveFileDragData(dataTransfer: DataTransfer, fileId: string, fileName: string) {
  dataTransfer.clearData()
  dataTransfer.setData(DRIVE_FILE_DRAG_MIME, fileId)
  dataTransfer.setData('text/plain', fileName)
  dataTransfer.effectAllowed = 'move'
}

export function getDriveFileDragId(dataTransfer: DataTransfer | null): string | null {
  if (!dataTransfer) return null
  const id = dataTransfer.getData(DRIVE_FILE_DRAG_MIME)
  return id || null
}

export function isDriveFileDrag(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false
  return dataTransfer.types.includes(DRIVE_FILE_DRAG_MIME)
}

export function isExternalFileDrag(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false
  return dataTransfer.types.includes('Files')
}
