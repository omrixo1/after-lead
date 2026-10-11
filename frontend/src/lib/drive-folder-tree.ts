import type { DriveFolder } from '@/lib/drive-storage'

/** Dossiers dont le parent est `parentId` (`null` = racine Drive). */
export function driveChildFolders(folders: DriveFolder[], parentId: string | null): DriveFolder[] {
  return folders
    .filter((f) => (f.parentFolderId ?? null) === parentId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

/** Ancêtres du dossier courant, de la racine vers le parent direct. */
export function driveFolderAncestors(
  folders: DriveFolder[],
  folderId: string,
): DriveFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]))
  const chain: DriveFolder[] = []
  let current = byId.get(folderId)
  const seen = new Set<string>()
  while (current?.parentFolderId) {
    if (seen.has(current.parentFolderId)) break
    seen.add(current.parentFolderId)
    const parent = byId.get(current.parentFolderId)
    if (!parent) break
    chain.unshift(parent)
    current = parent
  }
  return chain
}

/** Tous les descendants (sous-dossiers), sans inclure `folderId`. */
export function driveDescendantFolderIds(
  folders: DriveFolder[],
  folderId: string,
): string[] {
  const byParent = new Map<string | null, DriveFolder[]>()
  for (const f of folders) {
    const key = f.parentFolderId ?? null
    const list = byParent.get(key) ?? []
    list.push(f)
    byParent.set(key, list)
  }
  const out: string[] = []
  const stack = [...(byParent.get(folderId) ?? [])]
  while (stack.length) {
    const next = stack.pop()!
    out.push(next.id)
    const children = byParent.get(next.id)
    if (children?.length) stack.push(...children)
  }
  return out
}

export type DriveBreadcrumb = { id: string | null; label: string; to: string | null }
