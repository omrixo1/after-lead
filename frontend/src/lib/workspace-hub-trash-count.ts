import type { DriveTrash } from '@/lib/drive-storage'
import type { IdeaDumpTrash } from '@/lib/idea-dump-storage'

type DriveTrashLists = Pick<DriveTrash, 'folders' | 'files'>
type IdeaTrashLists = Pick<IdeaDumpTrash, 'folders' | 'notes'>

/** Notes affichées seules (hors dossier déjà listé en corbeille). */
function standaloneIdeaTrashNotes(trash: IdeaTrashLists) {
  return trash.notes.filter(
    (n) => !n.folderId || !trash.folders.some((f) => f.id === n.folderId),
  )
}

/** Fichiers affichés seuls (hors dossier déjà listé en corbeille). */
function standaloneDriveTrashFiles(trash: DriveTrashLists) {
  return trash.files.filter(
    (f) => !f.folderId || !trash.folders.some((d) => d.id === f.folderId),
  )
}

/** Nombre d’entrées visibles dans la corbeille (aligné sur les listes UI). */
export function countWorkspaceHubTrashItems(
  driveTrash: DriveTrashLists,
  ideaTrash: IdeaTrashLists,
): number {
  return (
    driveTrash.folders.length +
    standaloneDriveTrashFiles(driveTrash).length +
    ideaTrash.folders.length +
    standaloneIdeaTrashNotes(ideaTrash).length
  )
}

/** Taille totale des éléments en corbeille (fichiers Drive + images Notes). */
export function countWorkspaceHubTrashBytes(
  driveTrash: Pick<DriveTrash, 'files'>,
  ideaTrashTotalSizeBytes: number,
): number {
  const driveBytes = driveTrash.files.reduce(
    (acc, file) =>
      acc + (Number.isFinite(file.sizeBytes) ? Math.max(0, file.sizeBytes) : 0),
    0,
  )
  return driveBytes + Math.max(0, ideaTrashTotalSizeBytes)
}
