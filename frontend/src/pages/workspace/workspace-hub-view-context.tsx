import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import {
  loadWorkspaceHubView,
  persistWorkspaceHubView,
  type WorkspaceHubViewMode,
  type WorkspaceHubViewScope,
} from '@/lib/workspace-hub-view'

type WorkspaceHubViewContextValue = {
  driveView: WorkspaceHubViewMode
  setDriveView: (mode: WorkspaceHubViewMode) => void
  notesView: WorkspaceHubViewMode
  setNotesView: (mode: WorkspaceHubViewMode) => void
}

const WorkspaceHubViewContext = createContext<WorkspaceHubViewContextValue | null>(null)

export function WorkspaceHubViewProvider({ children }: { children: ReactNode }) {
  const [driveView, setDriveViewState] = useState<WorkspaceHubViewMode>(() =>
    loadWorkspaceHubView('drive'),
  )
  const [notesView, setNotesViewState] = useState<WorkspaceHubViewMode>(() =>
    loadWorkspaceHubView('notes'),
  )

  const setDriveView = useCallback((mode: WorkspaceHubViewMode) => {
    setDriveViewState(mode)
    persistWorkspaceHubView('drive', mode)
  }, [])

  const setNotesView = useCallback((mode: WorkspaceHubViewMode) => {
    setNotesViewState(mode)
    persistWorkspaceHubView('notes', mode)
  }, [])

  const value = useMemo(
    () => ({ driveView, setDriveView, notesView, setNotesView }),
    [driveView, setDriveView, notesView, setNotesView],
  )

  return (
    <WorkspaceHubViewContext.Provider value={value}>{children}</WorkspaceHubViewContext.Provider>
  )
}

export function useWorkspaceHubView(scope: WorkspaceHubViewScope) {
  const ctx = useContext(WorkspaceHubViewContext)
  if (!ctx) {
    throw new Error('useWorkspaceHubView must be used within WorkspaceHubViewProvider')
  }
  if (scope === 'drive') {
    return { view: ctx.driveView, setView: ctx.setDriveView }
  }
  return { view: ctx.notesView, setView: ctx.setNotesView }
}
