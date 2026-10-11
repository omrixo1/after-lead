import {
  isDrivePdfFile,
  isDrivePowerpointFile,
} from '@/lib/drive-file-icons'

const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/i
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|avi|ogv)$/i
const ZIP_EXT = /\.zip$/i
const ARCHIVE_EXT = /\.(rar|7z|tar|gz|bz2|xz|tgz|tbz2)$/i
const DOC_EXT = /\.(docx?|odt)$/i
const SHEET_EXT = /\.(xlsx?|ods)$/i
const CSV_EXT = /\.csv$/i
const TEXT_EXT = /\.(txt|md|rtf)$/i

export type DriveFileBrandKind =
  | 'pdf'
  | 'ppt'
  | 'audio'
  | 'zip'
  | 'archive'
  | 'video'
  | 'document'
  | 'spreadsheet'
  | 'csv'
  | 'text'

export function getDriveFileBrandKind(mime: string, name: string): DriveFileBrandKind | null {
  const lower = name.toLowerCase()

  if (isDrivePdfFile(mime, name)) return 'pdf'
  if (isDrivePowerpointFile(mime, name)) return 'ppt'
  if (mime.startsWith('audio/') || AUDIO_EXT.test(lower)) return 'audio'
  if (mime.includes('zip') || ZIP_EXT.test(lower)) return 'zip'
  if (
    mime.includes('archive') ||
    mime.includes('compressed') ||
    mime.includes('x-rar') ||
    ARCHIVE_EXT.test(lower)
  ) {
    return 'archive'
  }
  if (mime.startsWith('video/') || VIDEO_EXT.test(lower)) return 'video'
  if (
    mime.includes('word') ||
    mime.includes('wordprocessingml') ||
    mime.includes('msword') ||
    (mime.includes('document') && !mime.includes('presentation')) ||
    DOC_EXT.test(lower)
  ) {
    return 'document'
  }
  if (
    mime.includes('sheet') ||
    mime.includes('excel') ||
    mime.includes('spreadsheetml') ||
    SHEET_EXT.test(lower)
  ) {
    return 'spreadsheet'
  }
  if (mime.includes('csv') || CSV_EXT.test(lower)) return 'csv'
  if (
    mime.startsWith('text/') ||
    mime.includes('plain') ||
    TEXT_EXT.test(lower)
  ) {
    return 'text'
  }

  return null
}

/** Fond neutre des cartes (sans dégradé ni teinte forte). */
export function driveFileBrandPlateClass(_kind: DriveFileBrandKind): string {
  return 'bg-[#F8F9FA] dark:bg-muted/40'
}
