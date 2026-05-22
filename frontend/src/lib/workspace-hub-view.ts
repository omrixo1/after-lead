import { cn } from '@/lib/utils'

export const WORKSPACE_HUB_VIEW_MODES = ['grid', 'list', 'compact'] as const

export type WorkspaceHubViewMode = (typeof WORKSPACE_HUB_VIEW_MODES)[number]

export type WorkspaceHubViewScope = 'drive' | 'notes'

const STORAGE_KEY = 'erp_workspace_hub_view_v1'

type Stored = Partial<Record<WorkspaceHubViewScope, WorkspaceHubViewMode>>

let cache: Stored | undefined

function read(): Stored {
  if (cache) return cache
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    cache = raw ? (JSON.parse(raw) as Stored) : {}
  } catch {
    cache = {}
  }
  return cache
}

export function normalizeWorkspaceHubViewMode(raw: unknown): WorkspaceHubViewMode {
  return WORKSPACE_HUB_VIEW_MODES.includes(raw as WorkspaceHubViewMode)
    ? (raw as WorkspaceHubViewMode)
    : 'grid'
}

export function loadWorkspaceHubView(scope: WorkspaceHubViewScope): WorkspaceHubViewMode {
  return normalizeWorkspaceHubViewMode(read()[scope])
}

export function persistWorkspaceHubView(
  scope: WorkspaceHubViewScope,
  mode: WorkspaceHubViewMode,
): void {
  try {
    const next = { ...read(), [scope]: mode }
    cache = next
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

export const WORKSPACE_HUB_VIEW_LABELS: Record<WorkspaceHubViewMode, string> = {
  grid: 'Grille',
  list: 'Liste',
  compact: 'Compact',
}

export function workspaceHubFoldersListClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') {
    return 'grid grid-cols-2 gap-2 min-w-0 sm:grid-cols-4 sm:gap-3 md:grid-cols-6 xl:grid-cols-8'
  }
  return 'flex min-w-0 flex-col gap-2'
}

export function workspaceHubDriveFilesListClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') {
    return 'grid grid-cols-2 gap-2 min-w-0 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5'
  }
  return 'flex min-w-0 flex-col gap-2'
}

export function workspaceHubNotesListClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') {
    return 'grid grid-cols-2 gap-3 min-w-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
  }
  return cn('flex min-w-0 flex-col', view === 'compact' ? 'gap-1' : 'gap-2')
}

export function workspaceHubFileSkeletonClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') return 'h-[196px] w-full rounded-xl'
  if (view === 'compact') return 'h-11 w-full rounded-lg'
  return 'h-[3.25rem] w-full rounded-xl'
}

export function workspaceHubNoteSkeletonClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') return 'h-[176px] w-full rounded-xl'
  if (view === 'compact') return 'h-11 w-full rounded-lg'
  return 'h-16 w-full rounded-xl'
}

export function workspaceHubFolderSkeletonClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') return 'h-[104px] w-full rounded-xl'
  if (view === 'compact') return 'h-11 w-full rounded-lg'
  return 'h-14 w-full rounded-xl'
}

export function workspaceHubTrashListClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') {
    return 'grid grid-cols-2 gap-2 min-w-0 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5'
  }
  return cn('flex min-w-0 flex-col', view === 'compact' ? 'gap-1' : 'gap-2')
}

export function workspaceHubTrashSkeletonClass(view: WorkspaceHubViewMode): string {
  if (view === 'grid') return 'h-[120px] w-full rounded-xl'
  if (view === 'compact') return 'h-11 w-full rounded-lg'
  return 'h-[3.25rem] w-full rounded-xl'
}
