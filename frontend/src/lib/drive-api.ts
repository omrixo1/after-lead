import { apiFetch } from '@/lib/api'
import { getApiMediaBase } from '@/lib/api-base'
import type { DriveTrash, DriveWorkspace } from '@/lib/drive-storage'

export type DriveFolderRecord = DriveWorkspace['folders'][number]
export type DriveFileRecord = DriveWorkspace['files'][number]

export function resolveDriveFileUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  const base = getApiMediaBase()
  return `${base}${url.startsWith('/') ? url : `/${url}`}`
}

/** Flux authentifié via l’API (évite CORS / signatures S3 sur les URLs présignées). */
export function resolveDriveFileContentUrl(fileId: string): string {
  return resolveDriveFileUrl(`/drive/files/${fileId}/content`)
}

export function fetchDriveWorkspace(token: string) {
  return apiFetch<DriveWorkspace>('/drive/workspace', { token })
}

export function fetchDriveTrash(token: string) {
  return apiFetch<DriveTrash>('/drive/trash', { token })
}

export function createDriveFolder(
  token: string,
  body: {
    name: string
    color: DriveFolderRecord['color']
    parentFolderId?: string | null
  },
) {
  return apiFetch<DriveFolderRecord>('/drive/folders', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateDriveFolder(
  token: string,
  id: string,
  body: Partial<{ name: string; color: DriveFolderRecord['color'] }>,
) {
  return apiFetch<DriveFolderRecord>(`/drive/folders/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteDriveFolder(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/drive/folders/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function uploadDriveFile(
  token: string,
  file: File,
  folderId?: string | null,
): Promise<DriveFileRecord> {
  const form = new FormData()
  form.append('file', file)
  const q = folderId ? `?folderId=${encodeURIComponent(folderId)}` : ''
  return apiFetch<DriveFileRecord>(`/drive/files${q}`, {
    method: 'POST',
    token,
    body: form,
  })
}

export function updateDriveFile(
  token: string,
  id: string,
  body: Partial<{ name: string; folderId: string | null }>,
) {
  return apiFetch<DriveFileRecord>(`/drive/files/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteDriveFile(token: string, id: string) {
  return apiFetch<{ ok: true; deletedAt: string }>(`/drive/files/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function restoreDriveFolder(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/drive/folders/${id}/restore`, {
    method: 'POST',
    token,
  })
}

export function restoreDriveFile(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/drive/files/${id}/restore`, {
    method: 'POST',
    token,
  })
}

export function purgeDriveFolder(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/drive/folders/${id}/permanent`, {
    method: 'DELETE',
    token,
  })
}

export function purgeDriveFile(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/drive/files/${id}/permanent`, {
    method: 'DELETE',
    token,
  })
}

export async function downloadDriveFile(token: string, file: DriveFileRecord) {
  const url = resolveDriveFileContentUrl(file.id)
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())

  const res = await fetch(url, { headers })
  if (!res.ok) {
    throw new Error('Téléchargement impossible')
  }
  const blob = await res.blob()
  const objectUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = file.name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(objectUrl)
}
