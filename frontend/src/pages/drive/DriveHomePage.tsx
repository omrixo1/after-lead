import { useMemo, useRef } from 'react'

import {
  DriveDropZone,
  type DriveDropZoneHandle,
} from '@/components/drive/drive-drop-zone'
import { DriveAddMenuButton } from '@/components/drive/drive-add-menu-button'
import { DriveFileCardSkeleton } from '@/components/drive/drive-file-card'
import { DriveFileSortableList } from '@/components/drive/drive-file-sortable-list'
import { DriveFolderItem } from '@/components/drive/drive-folder-item'
import { drivePendingUploadsForFolder } from '@/lib/drive-pending-upload'
import { DriveSectionHeader } from '@/components/drive/drive-section-header'
import { sortDriveFilesForPlayer } from '@/lib/drive-preview'
import { ideaDumpStaggerStyle } from '@/lib/idea-dump-motion'
import {
  workspaceHubDriveFilesListClass,
  workspaceHubFileSkeletonClass,
  workspaceHubFoldersListClass,
} from '@/lib/workspace-hub-view'
import { workspaceHubDriveFolderPath } from '@/lib/workspace-hub-tabs'
import { cn } from '@/lib/utils'
import { useWorkspaceHubView } from '@/pages/workspace/workspace-hub-view-context'

import { driveChildFolders } from '@/lib/drive-folder-tree'
import { notifyDriveUploadResult } from '@/lib/drive-storage-quota'
import { WorkspaceHubDriveSurfaceContextMenu } from '@/components/workspace/workspace-hub-surface-context-menu'

import { useDriveContext } from './drive-context'

export function DriveHomePage() {
  const dropRef = useRef<DriveDropZoneHandle>(null)
  const { view } = useWorkspaceHubView('drive')
  const foldersListClass = workspaceHubFoldersListClass(view)
  const filesListClass = workspaceHubDriveFilesListClass(view)
  const fileSkeletonClass = workspaceHubFileSkeletonClass(view)

  const {
    workspace,
    syncing,
    hasCache,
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

  const awaitingFirstSync = syncing && !hasCache

  const rootFolders = useMemo(
    () => driveChildFolders(workspace.folders, null),
    [workspace.folders],
  )

  const folderIds = useMemo(
    () => new Set(workspace.folders.map((f) => f.id)),
    [workspace.folders],
  )

  const orphanFiles = useMemo(() => {
    return workspace.files.filter(
      (f) => f.folderId == null || !folderIds.has(f.folderId),
    )
  }, [workspace.files, folderIds])

  const pendingRootUploads = useMemo(
    () => drivePendingUploadsForFolder(pendingUploads, null),
    [pendingUploads],
  )

  const playerScope = useMemo(
    () => sortDriveFilesForPlayer(orphanFiles),
    [orphanFiles],
  )

  const onUploadRoot = async (files: File[]) => {
    const result = await handleUploadFiles(files, null)
    notifyDriveUploadResult(result)
  }

  const onMoveFileToFolder = async (fileId: string, folderId: string | null) => {
    const ok = await handleMoveFile(fileId, folderId)
    if (!ok) window.alert('Impossible de déplacer le fichier.')
  }

  const onMoveFileToRoot = async (fileId: string) => {
    const ok = await handleMoveFile(fileId, null)
    if (!ok) window.alert('Impossible de déplacer le fichier.')
  }

  return (
    <WorkspaceHubDriveSurfaceContextMenu
      onNewFolder={openCreateFolder}
      onUpload={() => dropRef.current?.openFilePicker()}
      disabled={!canUpload}
    >
    <DriveDropZone
      ref={dropRef}
      fillPage
      onUploadFiles={onUploadRoot}
      onMoveFileToRoot={onMoveFileToRoot}
      storageUsage={storageUsage}
      className="min-w-0 space-y-12"
    >
      <section aria-labelledby="drive-folders-heading" className="idea-dump-section-enter">
        <DriveSectionHeader
          id="drive-folders-heading"
          title="Dossiers"
          action={
            <DriveAddMenuButton
              onNewFolder={openCreateFolder}
              onUpload={() => dropRef.current?.openFilePicker()}
              uploadDisabled={!canUpload}
              uploadDisabledTitle={
                !canUpload
                  ? 'Espace Drive saturé — libérez de la place pour importer'
                  : undefined
              }
            />
          }
        />
        <div className="mt-4">
          <ul className={foldersListClass}>
            {rootFolders.map((folder, index) => (
              <li
                key={folder.id}
                className="idea-dump-stagger-item min-w-0"
                style={ideaDumpStaggerStyle(index)}
              >
                <DriveFolderItem
                  folder={folder}
                  fileCount={fileCountByFolderId(folder.id)}
                  to={workspaceHubDriveFolderPath(folder.id)}
                  view={view}
                  onEdit={() => openEditFolder(folder)}
                  onDelete={() => openDeleteFolderConfirm(folder)}
                  onMoveFile={onMoveFileToFolder}
                  onUploadFiles={async (files) => {
                    notifyDriveUploadResult(await handleUploadFiles(files, folder.id))
                  }}
                />
              </li>
            ))}
          </ul>
          {!awaitingFirstSync && rootFolders.length === 0 ? (
            <p className="mt-3 text-center text-sm text-[#868C98] dark:text-muted-foreground">
              Aucun dossier. Créez-en un pour organiser vos fichiers.
            </p>
          ) : null}
        </div>
      </section>

      <section
        aria-labelledby="drive-files-heading"
        className="idea-dump-section-enter border-t border-[#E8EAED] pt-10 dark:border-border"
      >
        <DriveSectionHeader id="drive-files-heading" title="Fichiers" />

        <div className="mt-6 space-y-6">
          {awaitingFirstSync ? (
            <ul className={filesListClass}>
              {Array.from({ length: 4 }).map((_, i) => (
                <li key={`file-skeleton-${i}`} aria-hidden>
                  <div
                    className={cn('animate-pulse bg-[#ECEEF2]/90 dark:bg-muted/60', fileSkeletonClass)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <>
              {pendingRootUploads.length > 0 ? (
                <div className="idea-dump-stagger-item" style={ideaDumpStaggerStyle(0)}>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#868C98] dark:text-muted-foreground">
                    Import en cours
                  </h3>
                  <ul className={filesListClass}>
                    {pendingRootUploads.map((pending) => (
                      <li key={pending.id}>
                        <DriveFileCardSkeleton pending={pending} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {orphanFiles.length > 0 ? (
                <div>
                  <p className="mb-3 text-xs text-[#868C98] dark:text-muted-foreground">
                    Glissez un fichier sur un dossier pour le ranger, ou ⋮⋮ pour réorganiser.
                  </p>
                  <DriveFileSortableList
                    folderId={null}
                    files={orphanFiles}
                    listClassName={filesListClass}
                    view={view}
                    previewScope={playerScope}
                    onDelete={openDeleteFileConfirm}
                    staggerOffset={pendingRootUploads.length > 0 ? 1 : 0}
                  />
                </div>
              ) : null}
            </>
          )}

          {!awaitingFirstSync && orphanFiles.length === 0 && pendingRootUploads.length === 0 ? (
            <p
              className={cn(
                'text-center text-sm text-[#868C98] dark:text-muted-foreground',
              )}
            >
              Aucun fichier sans dossier. Glissez un fichier sur un dossier, ou déposez-le ici pour l’importer.
            </p>
          ) : null}
        </div>
      </section>
    </DriveDropZone>
    </WorkspaceHubDriveSurfaceContextMenu>
  )
}
