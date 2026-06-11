import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'

import { registerBuilderBridgeListeners } from '@/dashboard/lib/builder-bridge'
import { createInitialStore, isCurrentMockStoreVersion } from '@/dashboard/data/seed'
import { hydrateMockStoreFromServer } from '@/dashboard/mock-api/mock-store-sync'
import { getStoreSnapshot, replaceStore } from '@/dashboard/mock-api/server-store'

import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import {
  WEBSITES_HUB_TAB_META,
  WEBSITES_HUB_TITLE,
  websitesHubHomePath,
  websitesHubTabClass,
  websitesHubTabFromPath,
  type WebsitesHubTab,
} from '@/lib/websites-hub-tabs'

function WebsitesHubTabBar({
  activeTab,
  onSelectTab,
}: {
  activeTab: WebsitesHubTab
  onSelectTab: (tab: WebsitesHubTab) => void
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div
        className="flex w-full min-w-0 flex-1 gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5"
        role="group"
        aria-label={WEBSITES_HUB_TITLE}
      >
        {WEBSITES_HUB_TAB_META.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={websitesHubTabClass(activeTab === tab.id)}
            aria-pressed={activeTab === tab.id}
          >
            <span className="truncate">{tab.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function WebsitesHubLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const appLayoutContext = useOutletContext<AppLayoutOutletContext>()
  const activeTab = websitesHubTabFromPath(location.pathname)

  useEffect(() => registerBuilderBridgeListeners(), [])

  useEffect(() => {
    if (!isCurrentMockStoreVersion(getStoreSnapshot())) {
      replaceStore(createInitialStore())
    }
    void hydrateMockStoreFromServer()
  }, [])

  function selectTab(tab: WebsitesHubTab) {
    if (tab === activeTab) return
    navigate(websitesHubHomePath(tab))
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[var(--erp-content-max-width,1642px)] space-y-4 pb-8 sm:space-y-6 sm:pb-10">
      <WebsitesHubTabBar activeTab={activeTab} onSelectTab={selectTab} />
      <Outlet context={appLayoutContext} />
    </div>
  )
}
