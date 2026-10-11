import {
  File,
  FileArchive,
  FileAudio,
  FileBox,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  type LucideIcon,
} from 'lucide-react'

const EXECUTABLE_EXT = /\.(exe|msi|app|bat|cmd|com|dmg|pkg|deb|rpm)$/i
const POWERPOINT_EXT = /\.(pptx?|potx?|pptm|potx?|ppsx?)$/i
const DOCX_EXT = /\.docx$/i
const SPREADSHEET_EXT = /\.(xlsx?|ods)$/i
const CSV_EXT = /\.csv$/i
const PDF_EXT = /\.pdf$/i

export function isDrivePdfFile(mime: string, name: string): boolean {
  const lower = name.toLowerCase()
  return mime === 'application/pdf' || mime.includes('pdf') || PDF_EXT.test(lower)
}

export function isDrivePowerpointFile(mime: string, name: string): boolean {
  const lower = name.toLowerCase()
  return (
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    POWERPOINT_EXT.test(lower)
  )
}

/** Word Open XML — aperçu mammoth dans le lecteur. */
export function isDriveDocxFile(mime: string, name: string): boolean {
  const lower = name.toLowerCase()
  return (
    mime.includes('wordprocessingml') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    DOCX_EXT.test(lower)
  )
}

export function isDriveSpreadsheetFile(mime: string, name: string): boolean {
  const lower = name.toLowerCase()
  return (
    mime.includes('spreadsheetml') ||
    mime.includes('excel') ||
    mime.includes('sheet') ||
    SPREADSHEET_EXT.test(lower) ||
    CSV_EXT.test(lower)
  )
}

export function driveFileIcon(mime: string, name: string): LucideIcon {
  const lower = name.toLowerCase()
  if (isDrivePowerpointFile(mime, name) || isDrivePdfFile(mime, name)) {
    return File
  }
  if (
    mime.includes('executable') ||
    (mime.includes('octet-stream') && EXECUTABLE_EXT.test(lower)) ||
    EXECUTABLE_EXT.test(lower)
  ) {
    return FileBox
  }
  if (mime.startsWith('image/')) return FileImage
  if (mime.startsWith('video/')) return FileVideo
  if (mime.startsWith('audio/')) return FileAudio
  if (
    mime.includes('word') ||
    mime.includes('text') ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.doc') ||
    lower.endsWith('.docx') ||
    lower.endsWith('.txt')
  ) {
    return FileText
  }
  if (
    mime.includes('sheet') ||
    mime.includes('excel') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.csv')
  ) {
    return FileSpreadsheet
  }
  if (
    mime.includes('zip') ||
    mime.includes('archive') ||
    lower.endsWith('.zip') ||
    lower.endsWith('.rar')
  ) {
    return FileArchive
  }
  return File
}
