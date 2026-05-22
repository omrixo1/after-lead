import { useLocation, useParams } from 'react-router-dom'

import { IdeaDumpFolderPageSkeleton } from '@/components/idea-dump/idea-dump-folder-page-skeleton'

import { readIdeaDumpFolderFromLocationState } from './idea-dump-navigation'

/** Fallback Suspense : affiche le nom du dossier si passé via `Link state`. */
export function IdeaDumpFolderRouteFallback() {
  const location = useLocation()
  const { folderId } = useParams<{ folderId: string }>()
  const folder = readIdeaDumpFolderFromLocationState(location.state, folderId)
  return <IdeaDumpFolderPageSkeleton folderName={folder?.name} />
}
