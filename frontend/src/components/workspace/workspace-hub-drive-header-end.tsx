import { DriveStorageMeter } from '@/components/drive/drive-storage-meter'
import { WorkspaceHubTrashButton } from '@/components/workspace/workspace-hub-trash-button'
import type { DriveStorageUsage } from '@/lib/drive-storage-quota'
import { cn } from '@/lib/utils'

type WorkspaceHubDriveHeaderEndProps = {
  storageUsage: DriveStorageUsage | null
  trashCount: number
  trashSizeBytes: number
  showTrash: boolean
}

export function WorkspaceHubDriveHeaderEnd({
  storageUsage,
  trashCount,
  trashSizeBytes,
  showTrash,
}: WorkspaceHubDriveHeaderEndProps) {
  if (!storageUsage && !showTrash) return null

  return (
    <div className={cn('flex shrink-0 items-center gap-2 sm:gap-3')}>
      {storageUsage ? <DriveStorageMeter usage={storageUsage} variant="compact" /> : null}
      {showTrash ? (
        <WorkspaceHubTrashButton trashCount={trashCount} trashSizeBytes={trashSizeBytes} />
      ) : null}
    </div>
  )
}
