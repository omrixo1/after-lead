export type IdeaNoteColor = 'none' | 'yellow' | 'pink' | 'blue' | 'mint' | 'lavender' | 'peach'

export type IdeaFolder = {
  id: string
  name: string
  color: IdeaNoteColor
  createdAt: string
  updatedAt: string
}

export type IdeaNote = {
  id: string
  body: string
  color: IdeaNoteColor
  folderId: string | null
  reminderAt: string | null
  createdAt: string
  updatedAt: string
  pinned?: boolean
}

export type IdeaDumpWorkspace = {
  folders: IdeaFolder[]
  notes: IdeaNote[]
}

export type IdeaDumpTrashMeta = {
  deletedAt: string
  purgeAt: string
  daysRemaining: number
}

export type IdeaDumpTrashFolder = IdeaFolder &
  IdeaDumpTrashMeta & {
    noteCount: number
  }

export type IdeaDumpTrashNote = IdeaNote & IdeaDumpTrashMeta

export type IdeaDumpTrash = {
  retentionDays: number
  folders: IdeaDumpTrashFolder[]
  notes: IdeaDumpTrashNote[]
  totalSizeBytes: number
}

export type IdeaDumpStorage = {
  usedBytes: number
}

export type IdeaNoteDraft = {
  body: string
  color: IdeaNoteColor
  folderId: string | null
  reminderAt: string | null
}

const NOTE_COLORS: IdeaNoteColor[] = ['none', 'yellow', 'pink', 'blue', 'mint', 'lavender', 'peach']

function storageKey(tenantId: string | undefined, userId: string) {
  return `erp-idea-dump:v2:${tenantId ?? 'no-tenant'}:${userId}`
}

function isNoteColor(v: unknown): v is IdeaNoteColor {
  return typeof v === 'string' && NOTE_COLORS.includes(v as IdeaNoteColor)
}

function normalizeNote(raw: Record<string, unknown>): IdeaNote | null {
  if (typeof raw.id !== 'string' || typeof raw.body !== 'string') return null
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt
  return {
    id: raw.id,
    body: raw.body,
    color: isNoteColor(raw.color) ? raw.color : 'none',
    folderId: typeof raw.folderId === 'string' ? raw.folderId : null,
    reminderAt: typeof raw.reminderAt === 'string' ? raw.reminderAt : null,
    createdAt,
    updatedAt,
    pinned: raw.pinned === true,
  }
}

function normalizeFolder(raw: Record<string, unknown>): IdeaFolder | null {
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt
  return {
    id: raw.id,
    name: raw.name,
    color: isNoteColor(raw.color) ? raw.color : 'blue',
    createdAt,
    updatedAt,
  }
}

function migrateLegacy(parsed: unknown): IdeaDumpWorkspace {
  if (Array.isArray(parsed)) {
    const notes = parsed
      .map((item) => (typeof item === 'object' && item != null ? normalizeNote(item as Record<string, unknown>) : null))
      .filter((n): n is IdeaNote => n != null)
    return { folders: [], notes }
  }
  if (typeof parsed === 'object' && parsed != null) {
    const obj = parsed as Record<string, unknown>
    const folders = Array.isArray(obj.folders)
      ? obj.folders
          .map((f) => (typeof f === 'object' && f != null ? normalizeFolder(f as Record<string, unknown>) : null))
          .filter((f): f is IdeaFolder => f != null)
      : []
    const notes = Array.isArray(obj.notes)
      ? obj.notes
          .map((n) => (typeof n === 'object' && n != null ? normalizeNote(n as Record<string, unknown>) : null))
          .filter((n): n is IdeaNote => n != null)
      : []
    return { folders, notes }
  }
  return { folders: [], notes: [] }
}

export function loadIdeaWorkspace(tenantId: string | undefined, userId: string): IdeaDumpWorkspace {
  try {
    const raw = localStorage.getItem(storageKey(tenantId, userId))
    if (!raw) return { folders: [], notes: [] }
    return migrateLegacy(JSON.parse(raw) as unknown)
  } catch {
    return { folders: [], notes: [] }
  }
}

export function saveIdeaWorkspace(tenantId: string | undefined, userId: string, workspace: IdeaDumpWorkspace) {
  localStorage.setItem(storageKey(tenantId, userId), JSON.stringify(workspace))
}

export function createIdeaNote(draft: IdeaNoteDraft): IdeaNote {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    body: draft.body.trim(),
    color: draft.color,
    folderId: draft.folderId,
    reminderAt: draft.reminderAt,
    createdAt: now,
    updatedAt: now,
  }
}

export function createIdeaFolder(name: string, color: IdeaNoteColor): IdeaFolder {
  const now = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    name: name.trim(),
    color,
    createdAt: now,
    updatedAt: now,
  }
}

/** @deprecated use loadIdeaWorkspace */
export function loadIdeaNotes(tenantId: string | undefined, userId: string): IdeaNote[] {
  return loadIdeaWorkspace(tenantId, userId).notes
}

/** @deprecated use saveIdeaWorkspace */
export function saveIdeaNotes(tenantId: string | undefined, userId: string, notes: IdeaNote[]) {
  const ws = loadIdeaWorkspace(tenantId, userId)
  saveIdeaWorkspace(tenantId, userId, { ...ws, notes })
}
