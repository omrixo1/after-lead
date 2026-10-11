let folderRoutePrefetched = false

/** Précharge le chunk de la page dossier (survol carte, montage layout). */
export function prefetchIdeaDumpFolderRoute() {
  if (folderRoutePrefetched) return
  folderRoutePrefetched = true
  void import('@/pages/idea-dump/IdeaDumpFolderPage')
}
