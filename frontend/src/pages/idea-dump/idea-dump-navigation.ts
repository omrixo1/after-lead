import type { IdeaFolder } from '@/lib/idea-dump-storage'

export type IdeaDumpFolderLocationState = {
  folder?: IdeaFolder
}

export function readIdeaDumpFolderFromLocationState(
  state: unknown,
  folderId: string | undefined,
): IdeaFolder | undefined {
  if (!folderId || typeof state !== 'object' || state == null) return undefined
  const folder = (state as IdeaDumpFolderLocationState).folder
  if (!folder || folder.id !== folderId) return undefined
  return folder
}
