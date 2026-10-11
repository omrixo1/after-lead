import { useCallback, useEffect, useState } from 'react'
import { useLocation, useOutletContext } from 'react-router-dom'

import { WorkspaceHubDriveHeaderEnd } from '@/components/workspace/workspace-hub-drive-header-end'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { useAuth } from '@/auth/auth-context'
import { fetchDriveTrash, fetchDriveWorkspace } from '@/lib/drive-api'
import { fetchIdeaDumpStorage, fetchIdeaDumpTrash } from '@/lib/idea-dump-api'
import {
  countWorkspaceHubTrashBytes,
  countWorkspaceHubTrashItems,
} from '@/lib/workspace-hub-trash-count'
import {
  buildDriveStorageUsage,
  computeHubStorageUsedBytes,
  type DriveStorageUsage,
} from '@/lib/drive-storage-quota'
import {
  isWorkspaceHubDriveTrashPath,
  isWorkspaceHubPath,
} from '@/lib/workspace-hub-tabs'

/** Actions Drive (stockage + corbeille) dans la barre de titre AppLayout. */
export function useWorkspaceHubPageHeader() {
  const { token } = useAuth()
  const location = useLocation()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const [trashCount, setTrashCount] = useState(0)
  const [trashSizeBytes, setTrashSizeBytes] = useState(0)
  const [storageUsage, setStorageUsage] = useState<DriveStorageUsage | null>(null)

  const reportTrashCount = useCallback((count: number) => {
    setTrashCount(count)
  }, [])

  const reportStorageUsage = useCallback((usage: DriveStorageUsage | null) => {
    setStorageUsage(usage)
  }, [])

  const refreshHubHeader = useCallback(async () => {
    if (!token) {
      setTrashCount(0)
      setTrashSizeBytes(0)
      setStorageUsage(null)
      return
    }
    try {
      const [workspace, driveTrash, ideaTrash, ideaStorage] = await Promise.all([
        fetchDriveWorkspace(token),
        fetchDriveTrash(token),
        fetchIdeaDumpTrash(token),
        fetchIdeaDumpStorage(token),
      ])
      setTrashCount(countWorkspaceHubTrashItems(driveTrash, ideaTrash))
      setTrashSizeBytes(
        countWorkspaceHubTrashBytes(driveTrash, ideaTrash.totalSizeBytes ?? 0),
      )
      const usedBytes = computeHubStorageUsedBytes({
        files: workspace.files,
        trashFiles: driveTrash.files,
        pendingUploads: [],
        notesStorageBytes: ideaStorage.usedBytes,
      })
      setStorageUsage(buildDriveStorageUsage(usedBytes))
    } catch {
      /* garde les dernières valeurs connues */
    }
  }, [token])

  useEffect(() => {
    if (!isWorkspaceHubPath(location.pathname)) {
      setPageHeaderEnd(null)
      return
    }

    const onTrashPage = isWorkspaceHubDriveTrashPath(location.pathname)
    setPageHeaderEnd(
      <WorkspaceHubDriveHeaderEnd
        storageUsage={storageUsage}
        trashCount={trashCount}
        trashSizeBytes={trashSizeBytes}
        showTrash={!onTrashPage}
      />,
    )
    return () => setPageHeaderEnd(null)
  }, [location.pathname, trashCount, trashSizeBytes, storageUsage, setPageHeaderEnd])

  useEffect(() => {
    if (!isWorkspaceHubPath(location.pathname)) return
    void refreshHubHeader()
  }, [location.pathname, refreshHubHeader])

  return { reportTrashCount, reportStorageUsage, refreshHubHeader }
}
