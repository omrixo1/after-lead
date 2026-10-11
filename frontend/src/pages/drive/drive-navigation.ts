import type { DriveFolder } from '@/lib/drive-storage'

export type DriveFolderLocationState = {
  folder?: DriveFolder
}

export function readDriveFolderFromLocationState(
  state: unknown,
  folderId: string | undefined,
): DriveFolder | undefined {
  if (!folderId || typeof state !== 'object' || state == null) return undefined
  const folder = (state as DriveFolderLocationState).folder
  if (!folder || folder.id !== folderId) return undefined
  return folder
}
