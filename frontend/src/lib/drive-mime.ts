import { isDrivePdfFile, isDrivePowerpointFile } from '@/lib/drive-file-icons'

/** Corrige le type MIME des blobs (souvent application/octet-stream côté S3). */
export function resolveDriveBlobMime(mime: string, name: string): string {
  if (isDrivePdfFile(mime, name)) return 'application/pdf'
  if (isDrivePowerpointFile(mime, name)) {
    return name.toLowerCase().endsWith('.ppt')
      ? 'application/vnd.ms-powerpoint'
      : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  }
  if (mime && mime !== 'application/octet-stream') return mime
  const lower = name.toLowerCase()
  if (/\.(jpe?g)$/i.test(lower)) return 'image/jpeg'
  if (/\.png$/i.test(lower)) return 'image/png'
  if (/\.webp$/i.test(lower)) return 'image/webp'
  if (/\.gif$/i.test(lower)) return 'image/gif'
  if (/\.svg$/i.test(lower)) return 'image/svg+xml'
  if (/\.avif$/i.test(lower)) return 'image/avif'
  if (/\.heic$/i.test(lower)) return 'image/heic'
  if (/\.bmp$/i.test(lower)) return 'image/bmp'
  if (/\.(mp4|webm)$/i.test(lower)) return lower.endsWith('.webm') ? 'video/webm' : 'video/mp4'
  if (/\.mp3$/i.test(lower)) return 'audio/mpeg'
  return mime || 'application/octet-stream'
}
