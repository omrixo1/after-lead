import { apiFetch } from '@/lib/api'
import { getApiMediaBase } from '@/lib/api-base'
import type {
  IdeaDumpStorage,
  IdeaDumpTrash,
  IdeaDumpWorkspace,
  IdeaNoteDraft,
} from '@/lib/idea-dump-storage'

export type IdeaFolderRecord = IdeaDumpWorkspace['folders'][number]
export type IdeaNoteRecord = IdeaDumpWorkspace['notes'][number]

/** URL absolue pour affichage (S3 public ou proxy API). */
export function resolveIdeaDumpMediaUrl(url: string): string {
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url
  const base = getApiMediaBase()
  return `${base}${url.startsWith('/') ? url : `/${url}`}`
}

export function fetchIdeaDumpWorkspace(token: string) {
  return apiFetch<IdeaDumpWorkspace>('/idea-dump/workspace', { token })
}

export function fetchIdeaDumpTrash(token: string) {
  return apiFetch<IdeaDumpTrash>('/idea-dump/trash', { token })
}

export function fetchIdeaDumpStorage(token: string) {
  return apiFetch<IdeaDumpStorage>('/idea-dump/storage', { token })
}

export function importIdeaDumpWorkspace(token: string, workspace: IdeaDumpWorkspace) {
  return apiFetch<IdeaDumpWorkspace>('/idea-dump/workspace/import', {
    method: 'POST',
    token,
    body: JSON.stringify(workspace),
  })
}

export function createIdeaDumpFolder(
  token: string,
  body: { name: string; color: IdeaFolderRecord['color'] },
) {
  return apiFetch<IdeaFolderRecord>('/idea-dump/folders', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateIdeaDumpFolder(
  token: string,
  id: string,
  body: Partial<{ name: string; color: IdeaFolderRecord['color'] }>,
) {
  return apiFetch<IdeaFolderRecord>(`/idea-dump/folders/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteIdeaDumpFolder(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/folders/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function restoreIdeaDumpFolder(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/folders/${id}/restore`, {
    method: 'POST',
    token,
  })
}

export function purgeIdeaDumpFolder(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/folders/${id}/permanent`, {
    method: 'DELETE',
    token,
  })
}

export function createIdeaDumpNote(token: string, body: IdeaNoteDraft) {
  return apiFetch<IdeaNoteRecord>('/idea-dump/notes', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateIdeaDumpNote(
  token: string,
  id: string,
  body: Partial<IdeaNoteDraft> & { pinned?: boolean },
) {
  return apiFetch<IdeaNoteRecord>(`/idea-dump/notes/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteIdeaDumpNote(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/notes/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function restoreIdeaDumpNote(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/notes/${id}/restore`, {
    method: 'POST',
    token,
  })
}

export function purgeIdeaDumpNote(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/notes/${id}/permanent`, {
    method: 'DELETE',
    token,
  })
}

export function deleteIdeaDumpAsset(token: string, assetId: string) {
  return apiFetch<{ ok: true }>(`/idea-dump/assets/${assetId}`, {
    method: 'DELETE',
    token,
  })
}

export function uploadIdeaDumpImage(
  token: string,
  file: File,
  noteId?: string | null,
): Promise<{ id: string; url: string; mime: string }> {
  const form = new FormData()
  form.append('file', file)
  const q = noteId ? `?noteId=${encodeURIComponent(noteId)}` : ''
  return apiFetch<{ id: string; url: string; mime: string }>(`/idea-dump/images${q}`, {
    method: 'POST',
    token,
    body: form,
  })
}
