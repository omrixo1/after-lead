import { resolveDriveFileContentUrl } from '@/lib/drive-api'
import { resolveDriveBlobMime } from '@/lib/drive-mime'
import type { DriveFile } from '@/lib/drive-storage'

const blobCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

export function peekDriveFileBlobUrl(fileId: string): string | null {
  return blobCache.get(fileId) ?? null
}

export function revokeDriveFileBlobUrl(fileId: string) {
  const cached = blobCache.get(fileId)
  if (cached) {
    URL.revokeObjectURL(cached)
    blobCache.delete(fileId)
  }
  inFlight.delete(fileId)
}

function driveAuthHeaders(token: string): Headers {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())
  return headers
}

export async function fetchAuthenticatedDriveFileBuffer(
  file: Pick<DriveFile, 'id'>,
  token: string,
): Promise<ArrayBuffer> {
  const url = resolveDriveFileContentUrl(file.id)
  const res = await fetch(url, { headers: driveAuthHeaders(token) })
  if (!res.ok) {
    throw new Error(`Fichier inaccessible (${res.status})`)
  }
  return res.arrayBuffer()
}

export async function getAuthenticatedDriveFileBlobUrl(
  file: DriveFile,
  token: string | null | undefined,
): Promise<string> {
  if (!token) throw new Error('Non connecté')

  const cached = blobCache.get(file.id)
  if (cached) return cached

  const pending = inFlight.get(file.id)
  if (pending) return pending

  const load = (async () => {
    const url = resolveDriveFileContentUrl(file.id)
    const res = await fetch(url, { headers: driveAuthHeaders(token) })
    if (!res.ok) {
      throw new Error(`Fichier inaccessible (${res.status})`)
    }
    const raw = await res.blob()
    const mime = resolveDriveBlobMime(raw.type || file.mime, file.name)
    const blob =
      raw.type === mime ? raw : new Blob([await raw.arrayBuffer()], { type: mime })
    const blobUrl = URL.createObjectURL(blob)
    blobCache.set(file.id, blobUrl)
    return blobUrl
  })()

  inFlight.set(file.id, load)
  try {
    return await load
  } catch (e) {
    inFlight.delete(file.id)
    throw e
  } finally {
    if (inFlight.get(file.id) === load) inFlight.delete(file.id)
  }
}
