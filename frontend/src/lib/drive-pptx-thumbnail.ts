const readyCache = new Set<string>()

export function peekDrivePptxThumbnailReady(fileId: string): boolean {
  return readyCache.has(fileId)
}

export function markDrivePptxThumbnailReady(fileId: string) {
  readyCache.add(fileId)
}

export function clearDrivePptxThumbnailReady(fileId: string) {
  readyCache.delete(fileId)
}
