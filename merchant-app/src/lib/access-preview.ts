import type { MyAccess } from '@/lib/team-api'

const KEY = 'erp.accessPreview.v1'

export type AccessPreview = {
  userId: string
  name: string
  access: MyAccess
}

export function readAccessPreview(): AccessPreview | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AccessPreview
    if (!parsed?.userId || !parsed.access) return null
    return parsed
  } catch {
    return null
  }
}

export function writeAccessPreview(next: AccessPreview | null) {
  if (typeof sessionStorage === 'undefined') return
  if (!next) sessionStorage.removeItem(KEY)
  else sessionStorage.setItem(KEY, JSON.stringify(next))
  window.dispatchEvent(new Event('erp-access-preview'))
}

export function isAccessPreviewActive(): boolean {
  return readAccessPreview() != null
}
