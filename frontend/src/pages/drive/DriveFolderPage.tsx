import { useCallback, useEffect, useMemo, useRef } from 'react'
import { ArrowLeft, Folder, MoreVertical } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { DriveDropZone, type DriveDropZoneHandle } from '@/components/drive/drive-drop-zone'
import { DriveFileCardSkeleton } from '@/components/drive/drive-file-card'
import { DriveFileSortableList } from '@/components/drive/drive-file-sortable-list'
import { DriveFolderBreadcrumbs } from '@/components/drive/drive-folder-breadcrumbs'
import { DriveFolderItem } from '@/components/drive/drive-folder-item'
import { DriveAddMenuButton } from '@/components/drive/drive-add-menu-button'
import { DriveSectionHeader } from '@/components/drive/drive-section-header'
import { drivePendingUploadsForFolder } from '@/lib/drive-pending-upload'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { sortDriveFilesForPlayer } from '@/lib/drive-preview'
import { driveChildFolders } from '@/lib/drive-folder-tree'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import { ideaDumpStaggerStyle } from '@/lib/idea-dump-motion'
import {
  workspaceHubDriveFilesListClass,
  workspaceHubFoldersListClass,
} from '@/lib/workspace-hub-view'
import { WORKSPACE_HUB_NAV_HREF, workspaceHubDriveFolderPath } from '@/lib/workspace-hub-tabs'
import { notifyDriveUploadResult } from '@/lib/drive-storage-quota'
import { WorkspaceHubDriveSurfaceContextMenu } from '@/components/workspace/workspace-hub-surface-context-menu'
import { cn } from '@/lib/utils'
import { useWorkspaceHubView } from '@/pages/workspace/workspace-hub-view-context'

import { useDriveContext } from './drive-context'
import { readDriveFolderFromLocationState } from './drive-navigation'

export function DriveFolderPage() {
  const { view } = useWorkspaceHubView('drive')
  const foldersListClass = workspaceHubFoldersListClass(view)
  const filesListClass = workspaceHubDriveFilesListClass(view)
  const { folderId } = useParams<{ folderId: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const dropRef = useRef<DriveDropZoneHandle>(null)

  const {
    workspace,
    syncing,
    pendingUploads,
    fileCountByFolderId,
    handleUploadFiles,
    storageUsage,
    canUpload,
    handleMoveFile,
    openDeleteFileConfirm,
    openCreateFolder,
    openEditFolder,
    openDeleteFolderConfirm,
  } = useDriveContext()

  const folderFromState = readDriveFolderFromLocationState(location.state, folderId)
  const folder = workspace.folders.find((f) => f.id === folderId) ?? folderFromState
  const palette = useIdeaDumpPalette(folder?.color ?? 'blue')

  useEffect(() => {
    if (syncing) return
    if (folderId && !folder) {
      navigate(WORKSPACE_HUB_NAV_HREF, { replace: true })
    }
  }, [syncing, folderId, folder, navigate])

  const childFolders = useMemo(() => {
    if (!folderId) return []
    return driveChildFolders(workspace.folders, folderId)
  }, [workspace.folders, folderId])

  const folderFiles = useMemo(() => {
    if (!folderId) return []
    return workspace.files.filter((f) => f.folderId === folderId)
  }, [workspace.files, folderId])

  const pendingFolderUploads = useMemo(
    () => (folderId ? drivePendingUploadsForFolder(pendingUploads, folderId) : []),
    [pendingUploads, folderId],
  )

  const playerScope = useMemo(
    () => sortDriveFilesForPlayer(folderFiles),
    [folderFiles],
  )

  const parentHref = folder?.parentFolderId
    ? workspaceHubDriveFolderPath(folder.parentFolderId)
    : WORKSPACE_HUB_NAV_HREF

  const onMoveFileToFolder = useCallback(
    async (fileId: string, targetFolderId: string | null) => {
      const ok = await handleMoveFile(fileId, targetFolderId)
      if (!ok) window.alert('Impossible de déplacer le fichier.')
    },
    [handleMoveFile],
  )

  const onUploadFiles = useCallback(
    async (files: File[]) => {
      if (!folder) return
      notifyDriveUploadResult(await handleUploadFiles(files, folder.id))
    },
    [folder, handleUploadFiles],
  )

  if (!folder) {
    return (
      <div className="min-w-0 space-y-4" aria-busy="true">
        <div className="h-8 w-48 animate-pulse rounded-md bg-[#ECEEF2] dark:bg-muted" />
        <div className="h-[120px] w-full max-w-xs animate-pulse rounded-xl bg-[#ECEEF2] dark:bg-muted" />
      </div>
    )
  }

  const isEmpty =
    childFolders.length === 0 &&
    folderFiles.length === 0 &&
    pendingFolderUploads.length === 0

  return (
    <WorkspaceHubDriveSurfaceContextMenu
      onNewFolder={() => openCreateFolder(folder.id)}
      onUpload={() => dropRef.current?.openFilePicker()}
      disabled={!canUpload}
    >
      <DriveDropZone
        ref={dropRef}
        fillPage
        className="idea-dump-section-enter min-w-0"
        onUploadFiles={onUploadFiles}
        onMoveFileToRoot={(fileId) => onMoveFileToFolder(fileId, null)}
        storageUsage={storageUsage}
      >
        <section aria-labelledby="drive-folder-view-heading" className="min-w-0 space-y-10">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="mt-0.5 shrink-0"
                  aria-label={folder.parentFolderId ? 'Dossier parent' : 'Retour au Drive'}
                  onClick={() => navigate(parentHref)}
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <div className="min-w-0 flex-1">
                  <DriveFolderBreadcrumbs folders={workspace.folders} currentFolder={folder} />
                  <div className="mt-2 flex items-center gap-2.5">
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: palette.iconBg, color: palette.iconColor }}
                    >
                      <Folder
                        className="size-4"
                        fill="currentColor"
                        fillOpacity={0.22}
                        strokeWidth={2}
                      />
                    </span>
                    <h2
                      id="drive-folder-view-heading"
                      className="truncate text-lg font-bold text-[#121212] dark:text-foreground"
                    >
                      {folder.name}
                    </h2>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <DriveAddMenuButton
                onNewFolder={() => openCreateFolder(folder.id)}
                onUpload={() => dropRef.current?.openFilePicker()}
                uploadDisabled={!canUpload}
                uploadDisabledTitle={
                  !canUpload
                    ? 'Espace Drive saturé — libérez de la place pour importer'
                    : undefined
                }
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="icon-sm" aria-label="Options dossier">
                    <MoreVertical className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="bottom" collisionPadding={12}>
                  <DropdownMenuItem onClick={() => openEditFolder(folder)}>Modifier</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => openDeleteFolderConfirm(folder)}
                  >
                    Supprimer
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {childFolders.length > 0 ? (
            <section aria-labelledby="drive-subfolders-heading">
              <DriveSectionHeader id="drive-subfolders-heading" title="Dossiers" />
              <ul className={cn('mt-4', foldersListClass)}>
                {childFolders.map((child, index) => (
                  <li
                    key={child.id}
                    className="idea-dump-stagger-item min-w-0"
                    style={ideaDumpStaggerStyle(index)}
                  >
                    <DriveFolderItem
                      folder={child}
                      fileCount={fileCountByFolderId(child.id)}
                      to={workspaceHubDriveFolderPath(child.id)}
                      view={view}
                      onEdit={() => openEditFolder(child)}
                      onDelete={() => openDeleteFolderConfirm(child)}
                      onMoveFile={onMoveFileToFolder}
                      onUploadFiles={async (files) => {
                        notifyDriveUploadResult(await handleUploadFiles(files, child.id))
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="drive-folder-files-heading">
            {childFolders.length === 0 ? (
              <DriveSectionHeader id="drive-folder-files-heading" title="Fichiers" />
            ) : (
              <h3
                id="drive-folder-files-heading"
                className="text-sm font-semibold text-[#121212] dark:text-foreground"
              >
                Fichiers
              </h3>
            )}

            <div className={cn(childFolders.length > 0 ? 'mt-4' : 'mt-6', 'space-y-6')}>
              {pendingFolderUploads.length > 0 ? (
                <div className="idea-dump-stagger-item" style={ideaDumpStaggerStyle(0)}>
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#868C98] dark:text-muted-foreground">
                    Import en cours
                  </h4>
                  <ul className={filesListClass}>
                    {pendingFolderUploads.map((pending) => (
                      <li key={pending.id}>
                        <DriveFileCardSkeleton pending={pending} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {folderFiles.length > 0 ? (
                <div>
                  <p className="mb-3 text-xs text-[#868C98] dark:text-muted-foreground">
                    Glissez un fichier sur un sous-dossier pour le déplacer, ou ⋮⋮ pour réorganiser.
                  </p>
                  <DriveFileSortableList
                    folderId={folder.id}
                    files={folderFiles}
                    listClassName={filesListClass}
                    view={view}
                    previewScope={playerScope}
                    onDelete={openDeleteFileConfirm}
                    staggerOffset={pendingFolderUploads.length > 0 ? 1 : 0}
                  />
                </div>
              ) : null}

              {isEmpty ? (
                <div
                  className={cn(
                    'rounded-2xl border border-dashed border-[#D8DCE3] bg-white/60 px-6 py-12 text-center dark:border-border dark:bg-card/40',
                  )}
                >
                  <p className="text-sm font-medium text-[#525866] dark:text-foreground">
                    Ce dossier est vide
                  </p>
                  <p className="mt-2 text-xs text-[#868C98] dark:text-muted-foreground">
                    Clic droit pour créer un sous-dossier ou importer des fichiers.
                  </p>
                </div>
              ) : null}
            </div>
          </section>
        </section>
      </DriveDropZone>
    </WorkspaceHubDriveSurfaceContextMenu>
  )
}
