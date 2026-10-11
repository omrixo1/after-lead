import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'

import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { useWorkspaceHubPageHeader } from '@/hooks/use-workspace-hub-page-header'
import {
  WORKSPACE_HUB_TAB_META,
  WORKSPACE_HUB_TITLE,
  isWorkspaceHubDriveTrashPath,
  workspaceHubHomePath,
  workspaceHubTabClass,
  workspaceHubTabFromPath,
  type WorkspaceHubTab,
} from '@/lib/workspace-hub-tabs'

import { WorkspaceHubViewToggle } from '@/components/workspace/workspace-hub-view-toggle'

import { WorkspaceHubDriveHeaderBridgeProvider } from './workspace-hub-drive-header-bridge'
import { WorkspaceHubViewProvider } from './workspace-hub-view-context'
import { useWorkspaceHubView } from './workspace-hub-view-context'

function WorkspaceHubTabBar({
  activeTab,
  onSelectTab,
  onTrashPage,
}: {
  activeTab: WorkspaceHubTab
  onSelectTab: (tab: WorkspaceHubTab) => void
  onTrashPage: boolean
}) {
  const { view: driveView, setView: setDriveView } = useWorkspaceHubView('drive')
  const { view: notesView, setView: setNotesView } = useWorkspaceHubView('notes')

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div
        className="flex w-full min-w-0 flex-1 gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5"
        role="group"
        aria-label={WORKSPACE_HUB_TITLE}
      >
        {WORKSPACE_HUB_TAB_META.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={workspaceHubTabClass(activeTab === tab.id)}
            aria-pressed={activeTab === tab.id}
          >
            <span className="truncate">{tab.label}</span>
          </button>
        ))}
      </div>
      {activeTab === 'notes' && !onTrashPage ? (
        <WorkspaceHubViewToggle value={notesView} onChange={setNotesView} />
      ) : activeTab === 'drive' ? (
        <WorkspaceHubViewToggle
          value={driveView}
          onChange={(mode) => {
            setDriveView(mode)
            if (onTrashPage) setNotesView(mode)
          }}
        />
      ) : null}
    </div>
  )
}

export function WorkspaceHubLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const appLayoutContext = useOutletContext<AppLayoutOutletContext>()
  const { reportTrashCount, reportStorageUsage, refreshHubHeader } = useWorkspaceHubPageHeader()
  const activeTab = workspaceHubTabFromPath(location.pathname)
  const onTrashPage = isWorkspaceHubDriveTrashPath(location.pathname)

  function selectTab(tab: WorkspaceHubTab) {
    if (tab === activeTab) return
    navigate(workspaceHubHomePath(tab))
  }

  return (
    <WorkspaceHubViewProvider>
      <div className="mx-auto w-full min-w-0 max-w-[var(--erp-content-max-width,1642px)] space-y-4 pb-8 sm:space-y-6 sm:pb-10">
        <WorkspaceHubTabBar
          activeTab={activeTab}
          onSelectTab={selectTab}
          onTrashPage={onTrashPage}
        />

        <WorkspaceHubDriveHeaderBridgeProvider
          reportTrashCount={reportTrashCount}
          reportStorageUsage={reportStorageUsage}
          refreshTrashCount={refreshHubHeader}
        >
          <Outlet context={appLayoutContext} />
        </WorkspaceHubDriveHeaderBridgeProvider>
      </div>
    </WorkspaceHubViewProvider>
  )
}
