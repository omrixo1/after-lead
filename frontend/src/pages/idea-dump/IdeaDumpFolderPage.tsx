import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Folder, MoreVertical } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'

import { IdeaDumpAddMenuButton } from '@/components/idea-dump/idea-dump-add-menu-button'
import {
  IdeaDumpFolderDropZone,
  type IdeaDumpFolderDropZoneHandle,
} from '@/components/idea-dump/idea-dump-folder-drop-zone'
import { IdeaDumpFolderPageSkeleton } from '@/components/idea-dump/idea-dump-folder-page-skeleton'
import { IdeaDumpNoteItem } from '@/components/idea-dump/idea-dump-note-item'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { prefetchIdeaDumpDocumentImport } from '@/lib/idea-dump-document-import'
import {
  importIdeaDumpDocumentsToFolder,
  type IdeaDumpFolderImportProgress,
} from '@/lib/idea-dump-folder-import'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import { groupNotesByTimePeriod } from '@/lib/idea-dump-note-time-groups'
import { ideaDumpStaggerStyle } from '@/lib/idea-dump-motion'
import {
  WORKSPACE_HUB_PATH_PREFIX,
  workspaceHubNotesFolderPath,
} from '@/lib/workspace-hub-tabs'
import { workspaceHubNotesListClass } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'
import { useWorkspaceHubView } from '@/pages/workspace/workspace-hub-view-context'

import { WorkspaceHubNotesSurfaceContextMenu } from '@/components/workspace/workspace-hub-surface-context-menu'

import { readIdeaDumpFolderFromLocationState } from './idea-dump-navigation'
import { useIdeaDumpContext } from './idea-dump-context'

export function IdeaDumpFolderPage() {
  const { view } = useWorkspaceHubView('notes')
  const notesListClass = workspaceHubNotesListClass(view)
  const { folderId } = useParams<{ folderId: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const {
    workspace,
    syncing,
    openCompose,
    openCreateFolder,
    openEditFolder,
    openDeleteFolderConfirm,
    handleDeleteNote,
    handleTogglePin,
    handleMoveNote,
    handleAutoSaveNote,
  } = useIdeaDumpContext()
  const { token } = useAuth()

  const dropRef = useRef<IdeaDumpFolderDropZoneHandle>(null)
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState<IdeaDumpFolderImportProgress | null>(
    null,
  )

  const folderFromState = readIdeaDumpFolderFromLocationState(location.state, folderId)
  const folder =
    workspace.folders.find((f) => f.id === folderId) ?? folderFromState
  const palette = useIdeaDumpPalette(folder?.color ?? 'none')
  const folderPath = folderId
    ? workspaceHubNotesFolderPath(folderId)
    : WORKSPACE_HUB_PATH_PREFIX

  useEffect(() => {
    prefetchIdeaDumpDocumentImport()
  }, [])

  useEffect(() => {
    if (syncing) return
    if (folderId && !folder) {
      navigate(WORKSPACE_HUB_PATH_PREFIX, { replace: true })
    }
  }, [syncing, folderId, folder, navigate])

  const folderNotes = useMemo(() => {
    if (!folderId) return []
    return workspace.notes.filter((n) => n.folderId === folderId)
  }, [workspace.notes, folderId])

  const noteGroups = useMemo(() => groupNotesByTimePeriod(folderNotes), [folderNotes])

  const onMoveNoteToFolder = useCallback(
    async (noteId: string, targetFolderId: string | null) => {
      const ok = await handleMoveNote(noteId, targetFolderId)
      if (!ok) window.alert('Impossible de déplacer la note.')
    },
    [handleMoveNote],
  )

  const onImportFiles = useCallback(
    async (files: File[]) => {
      if (!folder || importing) return
      setImporting(true)
      setImportProgress({ done: 0, total: files.length, fileName: files[0]?.name ?? '' })
      try {
        const result = await importIdeaDumpDocumentsToFolder({
          files,
          folderId: folder.id,
          color: folder.color,
          saveNote: (draft) => handleAutoSaveNote(draft, null),
          onProgress: setImportProgress,
        })
        if (result.failed.length > 0) {
          const lines = result.failed
            .slice(0, 5)
            .map((f) => `• ${f.fileName} : ${f.error}`)
          const more =
            result.failed.length > 5
              ? `\n… et ${result.failed.length - 5} autre(s) fichier(s).`
              : ''
          window.alert(
            `${result.succeeded.length} note(s) créée(s), ${result.failed.length} échec(s).\n\n${lines.join('\n')}${more}`,
          )
        }
      } finally {
        setImporting(false)
        setImportProgress(null)
      }
    },
    [folder, handleAutoSaveNote],
  )

  if (!folder) {
    return <IdeaDumpFolderPageSkeleton folderName={folderFromState?.name} />
  }

  return (
    <WorkspaceHubNotesSurfaceContextMenu
      onNewFolder={openCreateFolder}
      onNewNote={() => {
        if (!folder) return
        openCompose({
          folderId: folder.id,
          returnTo: workspaceHubNotesFolderPath(folder.id),
        })
      }}
      onImport={() => dropRef.current?.openFilePicker()}
      importDisabled={importing}
    >
    <IdeaDumpFolderDropZone
      ref={dropRef}
      fillPage
      className="idea-dump-section-enter min-w-0"
      disabled={importing}
      importing={importing}
      importProgress={importProgress}
      onImportFiles={onImportFiles}
      onMoveNoteToRoot={(noteId) => onMoveNoteToFolder(noteId, null)}
    >
      <section aria-labelledby="idea-folder-view-heading" className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="mt-0.5 shrink-0"
            aria-label="Retour aux dossiers"
            onClick={() => navigate(WORKSPACE_HUB_PATH_PREFIX)}
          >
            <ArrowLeft className="size-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                style={{ backgroundColor: palette.iconBg, color: palette.iconColor }}
              >
                <Folder className="size-4" fill="currentColor" fillOpacity={0.22} strokeWidth={2} />
              </span>
              <h2
                id="idea-folder-view-heading"
                className="truncate text-lg font-bold text-[#121212] dark:text-foreground"
              >
                {folder.name}
              </h2>
            </div>
            <p className="mt-1 pl-[46px] text-sm text-[#6B7280] dark:text-muted-foreground">
              {folderNotes.length} note{folderNotes.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <IdeaDumpAddMenuButton
            onNewFolder={openCreateFolder}
            onNewNote={() =>
              openCompose({
                folderId: folder.id,
                returnTo: folderPath,
              })
            }
            onImport={() => dropRef.current?.openFilePicker()}
            importDisabled={!token}
            importDisabledTitle={!token ? 'Connexion requise' : undefined}
            importing={importing}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Options dossier">
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => openEditFolder(folder)}>Modifier</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => openDeleteFolderConfirm(folder)}>
                Supprimer
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

        <div className="mt-6 space-y-6">
          {folderNotes.length > 0 ? (
            <p className="mb-3 text-xs text-[#868C98] dark:text-muted-foreground">
              Glissez une note vers un autre dossier, ou déposez-la sur la page pour la retirer du dossier.
            </p>
          ) : null}
          {noteGroups.map((group, groupIndex) => (
            <div
              key={group.id}
              className="idea-dump-stagger-item"
              style={ideaDumpStaggerStyle(groupIndex)}
            >
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#868C98] dark:text-muted-foreground">
                {group.label}
              </h3>
              <ul className={notesListClass}>
                {group.notes.map((note, noteIndex) => (
                  <li
                    key={note.id}
                    className="idea-dump-stagger-item"
                    style={ideaDumpStaggerStyle(noteIndex, 28)}
                  >
                    <IdeaDumpNoteItem
                      note={note}
                      view={view}
                      onOpen={() =>
                        openCompose({
                          note,
                          returnTo: folderPath,
                        })
                      }
                      onPin={() => void handleTogglePin(note.id)}
                      onDelete={() => void handleDeleteNote(note.id)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {folderNotes.length === 0 ? (
            <div
              className={cn(
                'rounded-2xl border border-dashed border-[#D8DCE3] bg-white/60 px-6 py-12 text-center dark:border-border dark:bg-card/40',
              )}
            >
              <p className="text-sm font-medium text-[#525866] dark:text-foreground">
                Aucune note dans ce dossier
              </p>
              <p className="mt-2 text-xs text-[#868C98] dark:text-muted-foreground">
                Glissez-déposez n’importe où sur la page, ou utilisez « Importer PDF / Word ».
              </p>
            </div>
          ) : null}
        </div>
      </section>
    </IdeaDumpFolderDropZone>
    </WorkspaceHubNotesSurfaceContextMenu>
  )
}
