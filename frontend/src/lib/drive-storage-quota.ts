import { formatFileSize } from '@/lib/drive-constants'
import type { DrivePendingUpload } from '@/lib/drive-pending-upload'
import type { DriveFile, DriveTrashFile } from '@/lib/drive-storage'

/** Quota provisoire (abonnement à brancher plus tard). */
export const DRIVE_STORAGE_QUOTA_BYTES = 50 * 1024 * 1024 * 1024

export type DriveStorageUsage = {
  usedBytes: number
  quotaBytes: number
  /** 0–100, plafonné. */
  usedPercent: number
  remainingBytes: number
  isNearlyFull: boolean
  isFull: boolean
}

type SizedItem = { sizeBytes: number }

function sumBytes(items: SizedItem[]): number {
  return items.reduce(
    (acc, item) =>
      acc + (Number.isFinite(item.sizeBytes) ? Math.max(0, item.sizeBytes) : 0),
    0,
  )
}

export function computeDriveStorageUsedBytes(input: {
  files: DriveFile[]
  trashFiles: DriveTrashFile[]
  pendingUploads: DrivePendingUpload[]
}): number {
  return (
    sumBytes(input.files) + sumBytes(input.trashFiles) + sumBytes(input.pendingUploads)
  )
}

/** Stockage hub : fichiers Drive (actifs + corbeille + en attente) + images Notes. */
export function computeHubStorageUsedBytes(input: {
  files: DriveFile[]
  trashFiles: DriveTrashFile[]
  pendingUploads: DrivePendingUpload[]
  notesStorageBytes: number
}): number {
  return computeDriveStorageUsedBytes(input) + Math.max(0, input.notesStorageBytes)
}

export function buildDriveStorageUsage(usedBytes: number): DriveStorageUsage {
  const quotaBytes = DRIVE_STORAGE_QUOTA_BYTES
  const safeUsed = Math.max(0, usedBytes)
  const usedPercent =
    quotaBytes > 0 ? Math.min(100, (safeUsed / quotaBytes) * 100) : 0
  const remainingBytes = Math.max(0, quotaBytes - safeUsed)

  return {
    usedBytes: safeUsed,
    quotaBytes,
    usedPercent,
    remainingBytes,
    isNearlyFull: usedPercent >= 90,
    isFull: usedPercent >= 99.5,
  }
}

export function formatDriveStorageSummary(usage: DriveStorageUsage): string {
  return `${formatFileSize(usage.usedBytes)} utilisés sur ${formatFileSize(usage.quotaBytes)}`
}

export function canAcceptDriveUploads(usage: DriveStorageUsage): boolean {
  return usage.remainingBytes > 0 && !usage.isFull
}

export function formatDriveStorageFullMessage(usage: DriveStorageUsage): string {
  return `Vous utilisez ${formatFileSize(usage.usedBytes)} sur ${formatFileSize(usage.quotaBytes)}. Videz la corbeille ou supprimez des fichiers avant d’importer.`
}

export function formatDriveStorageNearlyFullMessage(usage: DriveStorageUsage): string {
  const percent = Math.min(100, Math.round(usage.usedPercent))
  return `Il vous reste ${formatFileSize(usage.remainingBytes)} sur ${formatFileSize(usage.quotaBytes)} (${percent} % utilisés). Libérez de l’espace bientôt pour continuer à importer des fichiers.`
}

export function formatDriveStorageInsufficientMessage(
  usage: DriveStorageUsage,
  neededBytes: number,
): string {
  return `Espace insuffisant pour ces fichiers (${formatFileSize(neededBytes)} nécessaires, ${formatFileSize(usage.remainingBytes)} restants sur ${formatFileSize(usage.quotaBytes)}).`
}

export type DriveUploadQuotaSplit = {
  accepted: File[]
  skipped: File[]
  neededBytes: number
}

/** Répartit les fichiers selon l’espace restant (ordre conservé). */
export function splitFilesByDriveStorageQuota(
  files: File[],
  usage: DriveStorageUsage,
): DriveUploadQuotaSplit {
  if (!canAcceptDriveUploads(usage)) {
    const neededBytes = files.reduce((acc, f) => acc + Math.max(0, f.size), 0)
    return { accepted: [], skipped: files, neededBytes }
  }

  let remaining = usage.remainingBytes
  const accepted: File[] = []
  const skipped: File[] = []
  let neededBytes = 0

  for (const file of files) {
    const size = Math.max(0, file.size)
    if (size > remaining) {
      skipped.push(file)
      neededBytes += size
    } else {
      accepted.push(file)
      remaining -= size
    }
  }

  return { accepted, skipped, neededBytes }
}

export type DriveUploadResult = {
  succeeded: string[]
  failed: string[]
  quotaBlocked: boolean
  quotaSkipped: string[]
  quotaMessage: string | null
}

export function notifyDriveUploadResult(result: DriveUploadResult): void {
  if (result.quotaMessage) {
    const parts = [result.quotaMessage]
    if (result.succeeded.length > 0) {
      parts.push(
        `\n${result.succeeded.length} fichier(s) importé(s) avant d’atteindre la limite.`,
      )
    }
    if (result.failed.length > 0) {
      parts.push(
        `\n\nÉchec technique :\n• ${result.failed.slice(0, 5).join('\n• ')}`,
      )
    }
    window.alert(parts.join(''))
    return
  }

  if (result.failed.length > 0) {
    window.alert(
      `${result.failed.length} fichier(s) n’ont pas pu être importé(s).\n\n• ${result.failed.slice(0, 5).join('\n• ')}`,
    )
  }
}
