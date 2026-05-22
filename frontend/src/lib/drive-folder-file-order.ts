import type { DriveFile } from '@/lib/drive-storage'

const STORAGE_PREFIX = 'erp-drive-folder-order:'

function storageKey(folderId: string | null): string {
  return `${STORAGE_PREFIX}${folderId ?? '__root__'}`
}

function readRaw(key: string): string[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function mergeDriveFolderFileOrder(
  folderId: string | null,
  files: DriveFile[],
): string[] {
  const ids = files.map((f) => f.id)
  const known = new Set(ids)
  const saved = readRaw(storageKey(folderId)).filter((id) => known.has(id))
  const missing = ids.filter((id) => !saved.includes(id))
  return [...saved, ...missing]
}

export function sortDriveFilesByOrder(files: DriveFile[], order: string[]): DriveFile[] {
  const byId = new Map(files.map((f) => [f.id, f]))
  const sorted: DriveFile[] = []
  for (const id of order) {
    const file = byId.get(id)
    if (file) sorted.push(file)
  }
  for (const file of files) {
    if (!order.includes(file.id)) sorted.push(file)
  }
  return sorted
}

export function persistDriveFolderFileOrder(folderId: string | null, order: string[]) {
  try {
    localStorage.setItem(storageKey(folderId), JSON.stringify(order))
  } catch {
    /* quota */
  }
}
