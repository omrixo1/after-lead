import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'

import type { DriveStorageUsage } from '@/lib/drive-storage-quota'

type WorkspaceHubDriveHeaderBridgeValue = {
  reportTrashCount: (count: number) => void
  reportStorageUsage: (usage: DriveStorageUsage | null) => void
  refreshTrashCount: () => void | Promise<void>
}

const WorkspaceHubDriveHeaderBridgeContext =
  createContext<WorkspaceHubDriveHeaderBridgeValue | null>(null)

export function WorkspaceHubDriveHeaderBridgeProvider({
  reportTrashCount,
  reportStorageUsage,
  refreshTrashCount,
  children,
}: {
  reportTrashCount: (count: number) => void
  reportStorageUsage: (usage: DriveStorageUsage | null) => void
  refreshTrashCount: () => void | Promise<void>
  children: ReactNode
}) {
  const value = useMemo(
    () => ({ reportTrashCount, reportStorageUsage, refreshTrashCount }),
    [reportTrashCount, reportStorageUsage, refreshTrashCount],
  )
  return (
    <WorkspaceHubDriveHeaderBridgeContext.Provider value={value}>
      {children}
    </WorkspaceHubDriveHeaderBridgeContext.Provider>
  )
}

function useBridge() {
  return useContext(WorkspaceHubDriveHeaderBridgeContext)
}

/** Recharge stockage hub + corbeille (Drive + Notes) depuis l’API. */
export function useRefreshWorkspaceHubHeader() {
  return useBridge()?.refreshTrashCount
}

/** @deprecated Utiliser useRefreshWorkspaceHubHeader */
export function useRefreshWorkspaceHubTrashCount() {
  return useRefreshWorkspaceHubHeader()
}

/** Met à jour le badge corbeille de l’en-tête (Drive). */
export function useReportWorkspaceHubTrashCount(trashCount: number) {
  const report = useBridge()?.reportTrashCount

  useEffect(() => {
    report?.(trashCount)
  }, [trashCount, report])
}

/** Met à jour le compteur stockage de l’en-tête (Drive). */
export function useReportWorkspaceHubStorageUsage(usage: DriveStorageUsage) {
  const report = useBridge()?.reportStorageUsage

  useEffect(() => {
    report?.(usage)
  }, [
    report,
    usage.usedBytes,
    usage.quotaBytes,
    usage.usedPercent,
    usage.isNearlyFull,
    usage.isFull,
  ])
}
