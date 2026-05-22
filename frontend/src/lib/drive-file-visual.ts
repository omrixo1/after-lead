const IMAGE_EXT = /\.(webp|jpe?g|png|gif|heic|svg|bmp|avif)$/i
const PDF_EXT = /\.pdf$/i
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|avi|ogv)$/i
const DOC_EXT = /\.docx$/i
const PRESENTATION_EXT = /\.(pptx?|potx?)$/i
const EXECUTABLE_EXT = /\.(exe|msi|app|bat|cmd|com|dmg|pkg|deb|rpm)$/i

export type DriveCardVisualKind =
  | 'image'
  | 'pdf'
  | 'video'
  | 'document'
  | 'presentation'
  | 'executable'
  | 'icon'

export function driveCardVisualKind(mime: string, name: string): DriveCardVisualKind {
  const lower = name.toLowerCase()

  if (mime.startsWith('image/') || IMAGE_EXT.test(lower)) return 'image'
  if (mime === 'application/pdf' || PDF_EXT.test(lower)) return 'pdf'
  if (mime.startsWith('video/') || VIDEO_EXT.test(lower)) return 'video'
  if (
    mime.includes('wordprocessingml') ||
    mime.includes('msword') ||
    (mime.includes('document') && !mime.includes('presentation')) ||
    DOC_EXT.test(lower) ||
    lower.endsWith('.doc')
  ) {
    return 'document'
  }
  if (
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    PRESENTATION_EXT.test(lower)
  ) {
    return 'presentation'
  }
  if (
    mime.includes('executable') ||
    EXECUTABLE_EXT.test(lower) ||
    (mime.includes('octet-stream') && EXECUTABLE_EXT.test(lower))
  ) {
    return 'executable'
  }
  return 'icon'
}

export function driveCardNeedsBlob(visual: DriveCardVisualKind): boolean {
  return visual === 'image' || visual === 'pdf' || visual === 'video' || visual === 'document'
}
