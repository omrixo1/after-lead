import {
  isDriveDocxFile,
  isDrivePdfFile,
  isDrivePowerpointFile,
  isDriveSpreadsheetFile,
} from '@/lib/drive-file-icons'
import type { DriveFile } from '@/lib/drive-storage'

export type DrivePreviewKind =
  | 'image'
  | 'pdf'
  | 'presentation'
  | 'document'
  | 'spreadsheet'
  | 'video'
  | 'audio'
  | 'none'

const IMAGE_EXT = /\.(webp|jpe?g|png|gif|heic|svg|bmp|avif)$/i
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|avi|ogv)$/i
const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/i

export function drivePreviewKind(mime: string, name: string): DrivePreviewKind {
  const lower = name.toLowerCase()
  if (mime.startsWith('image/') || IMAGE_EXT.test(lower)) return 'image'
  if (isDrivePdfFile(mime, name)) return 'pdf'
  if (isDrivePowerpointFile(mime, name)) return 'presentation'
  if (isDriveDocxFile(mime, name)) return 'document'
  if (isDriveSpreadsheetFile(mime, name)) return 'spreadsheet'
  if (mime.startsWith('video/') || VIDEO_EXT.test(lower)) return 'video'
  if (mime.startsWith('audio/') || AUDIO_EXT.test(lower)) return 'audio'
  return 'none'
}

export function canDriveFilePreview(mime: string, name: string): boolean {
  return drivePreviewKind(mime, name) !== 'none'
}

export function filterDrivePreviewableFiles(files: DriveFile[]): DriveFile[] {
  return files.filter((f) => canDriveFilePreview(f.mime, f.name))
}

/** Ordre stable pour la navigation lecteur (plus récent en premier). */
export function sortDriveFilesForPlayer(files: DriveFile[]): DriveFile[] {
  return [...files].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
}
