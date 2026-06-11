import { useEffect, useMemo, useState } from 'react'

import { IdeaDumpAddMenuButton } from '@/components/idea-dump/idea-dump-add-menu-button'
import { IdeaDumpFolderItem } from '@/components/idea-dump/idea-dump-folder-item'
import { Button } from '@/components/ui/button'
import { IdeaDumpMonthNavigator } from '@/components/idea-dump/idea-dump-month-navigator'
import { IdeaDumpNoteItem } from '@/components/idea-dump/idea-dump-note-item'
import { IdeaDumpSectionHeader } from '@/components/idea-dump/idea-dump-section-header'
import { IdeaDumpTimeTabs } from '@/components/idea-dump/idea-dump-time-tabs'
import {
  IDEA_DUMP_FOLDER_GRID_COLLAPSED_MAX,
  type IdeaTimeFilter,
} from '@/lib/idea-dump-constants'
import { isInCalendarMonth, isInTimeRange } from '@/lib/idea-dump-filters'
import { groupNotesByTimePeriod } from '@/lib/idea-dump-note-time-groups'
import { ideaDumpStaggerStyle } from '@/lib/idea-dump-motion'
import {
  WORKSPACE_HUB_PATH_PREFIX,
  workspaceHubNotesFolderPath,
} from '@/lib/workspace-hub-tabs'
import {
  workspaceHubFoldersListClass,
  workspaceHubNoteSkeletonClass,
  workspaceHubNotesListClass,
} from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'
import { useWorkspaceHubView } from '@/pages/workspace/workspace-hub-view-context'

import { WorkspaceHubNotesSurfaceContextMenu } from '@/components/workspace/workspace-hub-surface-context-menu'

import { useIdeaDumpContext } from './idea-dump-context'

export function IdeaDumpHomePage() {
  const { view } = useWorkspaceHubView('notes')
  const foldersListClass = workspaceHubFoldersListClass(view)
  const notesListClass = workspaceHubNotesListClass(view)
  const noteSkeletonClass = workspaceHubNoteSkeletonClass(view)
  const {
    workspace,
    syncing,
    hasCache,
    openCompose,
    openCreateFolder,
    openEditFolder,
    openDeleteFolderConfirm,
    handleDeleteNote,
    handleTogglePin,
    handleMoveNote,
    noteCountByFolderId,
  } = useIdeaDumpContext()

  const awaitingFirstSync = syncing && !hasCache

  /** `null` = filtre par mois (navigateur) ; sinon onglet de période actif. */
  const [folderTimeFilter, setFolderTimeFilter] = useState<IdeaTimeFilter | null>('all')
  const [viewMonth, setViewMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [showAllFolders, setShowAllFolders] = useState(false)

  const folderIdsWithNoteActivityInMonth = useMemo(() => {
    const ids = new Set<string>()
    for (const note of workspace.notes) {
      if (note.folderId && isInCalendarMonth(note.updatedAt, viewMonth)) {
        ids.add(note.folderId)
      }
    }
    return ids
  }, [workspace.notes, viewMonth])

  const filteredFolders = useMemo(() => {
    return workspace.folders
      .filter((f) => {
        if (folderTimeFilter !== null) {
          if (folderTimeFilter === 'all') return true
          return isInTimeRange(f.updatedAt, folderTimeFilter)
        }
        return (
          isInCalendarMonth(f.updatedAt, viewMonth) ||
          folderIdsWithNoteActivityInMonth.has(f.id)
        )
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  }, [workspace.folders, folderTimeFilter, viewMonth, folderIdsWithNoteActivityInMonth])

  useEffect(() => {
    setShowAllFolders(false)
  }, [folderTimeFilter, viewMonth])

  const folderGridHasMore = filteredFolders.length > IDEA_DUMP_FOLDER_GRID_COLLAPSED_MAX
  const visibleFolders =
    folderGridHasMore && !showAllFolders
      ? filteredFolders.slice(0, IDEA_DUMP_FOLDER_GRID_COLLAPSED_MAX)
      : filteredFolders

  const folderIds = useMemo(
    () => new Set(workspace.folders.map((f) => f.id)),
    [workspace.folders],
  )

  /** Notes sans dossier (orphelines). */
  const orphanNotes = useMemo(() => {
    return workspace.notes.filter(
      (n) => n.folderId == null || !folderIds.has(n.folderId),
    )
  }, [workspace.notes, folderIds])

  const orphanNoteGroups = useMemo(
    () => groupNotesByTimePeriod(orphanNotes),
    [orphanNotes],
  )

  const onMoveNoteToFolder = async (noteId: string, targetFolderId: string | null) => {
    const ok = await handleMoveNote(noteId, targetFolderId)
    if (!ok) window.alert('Impossible de déplacer la note.')
  }

  return (
    <WorkspaceHubNotesSurfaceContextMenu
      onNewFolder={openCreateFolder}
      onNewNote={() => openCompose({ folderId: null, returnTo: WORKSPACE_HUB_PATH_PREFIX })}
      onImport={() => {}}
      importDisabled
    >
    <div className="min-w-0 space-y-12">
      <section aria-labelledby="idea-folders-heading" className="idea-dump-section-enter">
        <IdeaDumpSectionHeader
          id="idea-folders-heading"
          title="Dossiers"
          action={
            <IdeaDumpAddMenuButton
              onNewFolder={openCreateFolder}
              onNewNote={() =>
                openCompose({ folderId: null, returnTo: WORKSPACE_HUB_PATH_PREFIX })
              }
            />
          }
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <IdeaDumpTimeTabs
            value={folderTimeFilter}
            onChange={(filter) => {
              setFolderTimeFilter(filter)
              if (filter === 'month') {
                const now = new Date()
                setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1))
              }
            }}
          />
          <IdeaDumpMonthNavigator
            value={viewMonth}
            onChange={(month) => {
              setViewMonth(month)
              setFolderTimeFilter(null)
            }}
          />
        </div>
        <div className="mt-4">
          <ul className={foldersListClass}>
            {visibleFolders.map((folder, index) => (
              <li
                key={folder.id}
                className="idea-dump-stagger-item min-w-0"
                style={ideaDumpStaggerStyle(index)}
              >
                <IdeaDumpFolderItem
                  folder={folder}
                  noteCount={noteCountByFolderId(folder.id)}
                  to={workspaceHubNotesFolderPath(folder.id)}
                  view={view}
                  onEdit={() => openEditFolder(folder)}
                  onDelete={() => openDeleteFolderConfirm(folder)}
                  onMoveNote={onMoveNoteToFolder}
                />
              </li>
            ))}
          </ul>
          {folderGridHasMore ? (
            <div className="mt-3 flex justify-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-[#525866] dark:text-muted-foreground"
                onClick={() => setShowAllFolders((open) => !open)}
              >
                {showAllFolders
                  ? 'Voir moins'
                  : `Voir tout (${filteredFolders.length})`}
              </Button>
            </div>
          ) : null}
        </div>
        {!awaitingFirstSync && workspace.folders.length > 0 && filteredFolders.length === 0 ? (
          <p className="mt-3 text-center text-sm text-[#868C98] dark:text-muted-foreground">
            {folderTimeFilter === null
              ? 'Aucun dossier pour ce mois.'
              : folderTimeFilter === 'all'
                ? 'Aucun dossier.'
                : 'Aucun dossier pour cette période.'}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="idea-notes-heading" className="idea-dump-section-enter border-t border-[#E8EAED] pt-10 dark:border-border">
        <IdeaDumpSectionHeader id="idea-notes-heading" title="Notes" />

        <div className="mt-6 space-y-6">
          {awaitingFirstSync ? (
            <ul className={notesListClass}>
              {Array.from({ length: 4 }).map((_, i) => (
                <li key={`note-skeleton-${i}`} aria-hidden>
                  <div
                    className={cn(
                      'animate-pulse bg-[#ECEEF2]/90 dark:bg-muted/60',
                      noteSkeletonClass,
                    )}
                  />
                </li>
              ))}
            </ul>
          ) : (
            orphanNoteGroups.map((group, groupIndex) => (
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
                            returnTo: WORKSPACE_HUB_PATH_PREFIX,
                          })
                        }
                        onPin={() => void handleTogglePin(note.id)}
                        onDelete={() => void handleDeleteNote(note.id)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}

          {!awaitingFirstSync && orphanNotes.length === 0 ? (
            <p
              className={cn(
                'text-center text-sm text-[#868C98] dark:text-muted-foreground',
              )}
            >
              Aucune note sans dossier.
            </p>
          ) : null}
        </div>
      </section>
    </div>
    </WorkspaceHubNotesSurfaceContextMenu>
  )
}
