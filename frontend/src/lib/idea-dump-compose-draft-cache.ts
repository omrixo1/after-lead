import type { IdeaNoteColor } from '@/lib/idea-dump-storage'

const DRAFT_VERSION = 1

export type IdeaComposeDraft = {
  version: typeof DRAFT_VERSION
  title: string
  content: string
  color: IdeaNoteColor
  folderId: string | null
  reminderLocal: string
  savedNoteId: string | null
  updatedAt: string
}

function draftKey(tenantId: string | undefined, userId: string, noteKey: string) {
  return `erp-idea-dump:compose:v${DRAFT_VERSION}:${tenantId ?? 'no-tenant'}:${userId}:${noteKey}`
}

export function composeNoteKey(noteId: string | null | undefined, defaultFolderId?: string | null) {
  if (noteId) return noteId
  return `new:${defaultFolderId ?? 'none'}`
}

export function loadComposeDraft(
  tenantId: string | undefined,
  userId: string,
  noteKey: string,
): IdeaComposeDraft | null {
  if (!userId || typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(draftKey(tenantId, userId, noteKey))
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed == null) return null
    const d = parsed as IdeaComposeDraft
    if (d.version !== DRAFT_VERSION || typeof d.updatedAt !== 'string') return null
    return d
  } catch {
    return null
  }
}

function writeComposeDraft(
  tenantId: string | undefined,
  userId: string,
  noteKey: string,
  draft: IdeaComposeDraft,
) {
  if (!userId) return
  try {
    sessionStorage.setItem(draftKey(tenantId, userId, noteKey), JSON.stringify(draft))
  } catch {
    /* quota */
  }
}

export function clearComposeDraft(
  tenantId: string | undefined,
  userId: string,
  noteKey: string,
) {
  if (!userId || typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(draftKey(tenantId, userId, noteKey))
  } catch {
    /* ignore */
  }
}

let draftTimer: ReturnType<typeof setTimeout> | null = null
let pendingDraft: {
  tenantId?: string
  userId: string
  noteKey: string
  draft: IdeaComposeDraft
} | null = null

/** Brouillon compose en sessionStorage (léger, pas de réécriture du workspace complet). */
export function scheduleComposeDraft(
  tenantId: string | undefined,
  userId: string,
  noteKey: string,
  draft: Omit<IdeaComposeDraft, 'version' | 'updatedAt'> & { updatedAt?: string },
  debounceMs = 400,
) {
  if (!userId) return
  const envelope: IdeaComposeDraft = {
    version: DRAFT_VERSION,
    ...draft,
    updatedAt: draft.updatedAt ?? new Date().toISOString(),
  }
  pendingDraft = { tenantId, userId, noteKey, draft: envelope }
  if (draftTimer) clearTimeout(draftTimer)
  draftTimer = setTimeout(() => {
    if (pendingDraft) {
      writeComposeDraft(
        pendingDraft.tenantId,
        pendingDraft.userId,
        pendingDraft.noteKey,
        pendingDraft.draft,
      )
      pendingDraft = null
    }
    draftTimer = null
  }, debounceMs)
}

export function flushComposeDraft() {
  if (draftTimer) clearTimeout(draftTimer)
  if (pendingDraft) {
    writeComposeDraft(
      pendingDraft.tenantId,
      pendingDraft.userId,
      pendingDraft.noteKey,
      pendingDraft.draft,
    )
    pendingDraft = null
  }
  draftTimer = null
}
