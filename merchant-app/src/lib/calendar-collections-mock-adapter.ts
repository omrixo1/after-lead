/* i18n-ignore-file — mock store; UI copy is elsewhere. */
import { hasUiPermission } from '@/auth/access'
import { HR_MODULE_ENABLED } from '@/lib/hr-features'
import type {
  CalendarAppRow,
  CalendarAppSourceKey,
  CalendarCollectionVisibility,
  CalendarCollectionsSnapshot,
  CalendarCustomRow,
  CreateCalendarCollectionInput,
  DeleteCalendarMode,
  DeleteCalendarResult,
  PatchCalendarCollectionInput,
  PatchCalendarPrefInput,
} from '@/lib/calendar-collections-types'
import { DEFAULT_APP_SOURCE_COLORS } from '@/lib/calendar-collections-types'

const STORAGE_KEY = 'erp.calendarCollections.v1'

const APP_KEYS_BASE: CalendarAppSourceKey[] = [
  'callbacks',
  'deliveries',
  'pickups',
  'handouts',
  'purchases',
  'expenses',
  'closed',
]

type Pref = { color?: string; hidden?: boolean; sortOrder?: number }

type Store = {
  custom: Array<{
    id: string
    tenantId: string
    ownerUserId: string
    name: string
    color: string
    visibility: CalendarCollectionVisibility
    memberUserIds: string[]
    sortOrder: number
    isDefault: boolean
    legacyKey: 'personal' | 'team' | null
    deletedAt: string | null
    eventCount: number
  }>
  prefs: Record<string, Pref>
  /** Soft-deleted calendars kept for undo (id → snapshot). */
  trash: Record<
    string,
    {
      row: Store['custom'][number]
      mode: DeleteCalendarMode
      expiresAt: number
    }
  >
  /** eventId → custom calendarId (mock overlay until API). */
  eventCalendar: Record<string, string>
}

function emptyStore(): Store {
  return { custom: [], prefs: {}, trash: {}, eventCalendar: {} }
}

function load(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyStore()
    return { ...emptyStore(), ...(JSON.parse(raw) as Store) }
  } catch {
    return emptyStore()
  }
}

function save(store: Store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}

function ensureDefaults(store: Store, tenantId: string, userId: string): boolean {
  let changed = false
  const hasPersonal = store.custom.some(
    (c) =>
      c.tenantId === tenantId &&
      c.ownerUserId === userId &&
      c.legacyKey === 'personal' &&
      !c.deletedAt,
  )
  if (!hasPersonal) {
    store.custom.push({
      id: `cc_personal_${tenantId}_${userId}`,
      tenantId,
      ownerUserId: userId,
      name: 'Mes événements',
      color: '#2bb3d6',
      visibility: 'PRIVATE',
      memberUserIds: [],
      sortOrder: 0,
      isDefault: true,
      legacyKey: 'personal',
      deletedAt: null,
      eventCount: 0,
    })
    changed = true
  }
  const hasTeam = store.custom.some(
    (c) => c.tenantId === tenantId && c.legacyKey === 'team' && !c.deletedAt,
  )
  if (!hasTeam) {
    store.custom.push({
      id: `cc_team_${tenantId}`,
      tenantId,
      ownerUserId: userId,
      name: 'Équipe',
      color: '#8a63f2',
      visibility: 'TEAM',
      memberUserIds: [],
      sortOrder: 1,
      isDefault: true,
      legacyKey: 'team',
      deletedAt: null,
      eventCount: 0,
    })
    changed = true
  }
  return changed
}

function appKeys(): CalendarAppSourceKey[] {
  return HR_MODULE_ENABLED ? [...APP_KEYS_BASE, 'leaves'] : [...APP_KEYS_BASE]
}

function canManageTeam(_role?: string) {
  return hasUiPermission('calendar.manage')
}

export type CalendarCollectionsAdapter = {
  readonly mode: 'mock' | 'api'
  list(ctx: {
    tenantId: string
    userId: string
    membershipRole?: string
  }): Promise<CalendarCollectionsSnapshot>
  create(
    ctx: { tenantId: string; userId: string },
    input: CreateCalendarCollectionInput,
  ): Promise<CalendarCustomRow>
  patch(
    ctx: { tenantId: string; userId: string; membershipRole?: string },
    id: string,
    input: PatchCalendarCollectionInput,
  ): Promise<CalendarCustomRow>
  patchPref(
    ctx: { tenantId: string; userId: string },
    sourceKey: string,
    input: PatchCalendarPrefInput,
  ): Promise<void>
  reorder(
    ctx: { tenantId: string; userId: string },
    group: 'app' | 'custom',
    orderedIds: string[],
  ): Promise<void>
  delete(
    ctx: { tenantId: string; userId: string; membershipRole?: string },
    id: string,
    mode: DeleteCalendarMode,
  ): Promise<DeleteCalendarResult>
  undoDelete(ctx: { tenantId: string; userId: string }, undoToken: string): Promise<void>
  /** Mock: bind a manual event id to a custom collection for colour / filter. */
  bindEvent(eventId: string, calendarId: string): void
  getEventCalendarId(eventId: string): string | null
}

function toCustomRow(
  c: Store['custom'][number],
  userId: string,
  membershipRole?: string,
  pref?: Pref,
): CalendarCustomRow {
  const isOwner = c.ownerUserId === userId
  const isTeamDefault = c.legacyKey === 'team'
  const admin = canManageTeam(membershipRole)
  const canEdit = isTeamDefault ? admin || isOwner : isOwner
  const canDelete = !c.isDefault && isOwner
  const canShare = canEdit && !c.isDefault
  return {
    kind: 'custom',
    id: c.id,
    name: c.name,
    color: pref?.color ?? c.color,
    visibility: c.visibility,
    memberUserIds: c.memberUserIds,
    sortOrder: pref?.sortOrder ?? c.sortOrder,
    isDefault: c.isDefault,
    legacyKey: c.legacyKey,
    ownerUserId: c.ownerUserId,
    canEdit,
    canDelete,
    canShare,
    hidden: Boolean(pref?.hidden),
    eventCount: c.eventCount,
    deletedAt: c.deletedAt,
  }
}

export function createCalendarCollectionsMockAdapter(): CalendarCollectionsAdapter {
  return {
    mode: 'mock',

    async list(ctx) {
      const store = load()
      if (ensureDefaults(store, ctx.tenantId, ctx.userId)) save(store)

      const app: CalendarAppRow[] = appKeys().map((sourceKey, i) => {
        const id = `app:${sourceKey}`
        const pref = store.prefs[`${ctx.userId}:${id}`]
        return {
          kind: 'app',
          id,
          sourceKey,
          color: pref?.color ?? DEFAULT_APP_SOURCE_COLORS[sourceKey],
          hidden: Boolean(pref?.hidden),
          sortOrder: pref?.sortOrder ?? i,
        }
      })
      app.sort((a, b) => a.sortOrder - b.sortOrder)

      const custom = store.custom
        .filter(
          (c) =>
            c.tenantId === ctx.tenantId &&
            !c.deletedAt &&
            (c.ownerUserId === ctx.userId ||
              c.visibility === 'TEAM' ||
              (c.visibility === 'MEMBERS' && c.memberUserIds.includes(ctx.userId)) ||
              c.legacyKey === 'team'),
        )
        .map((c) =>
          toCustomRow(c, ctx.userId, ctx.membershipRole, store.prefs[`${ctx.userId}:${c.id}`]),
        )
        .sort((a, b) => a.sortOrder - b.sortOrder)

      return { app, custom }
    },

    async create(ctx, input) {
      const store = load()
      ensureDefaults(store, ctx.tenantId, ctx.userId)
      const maxOrder = Math.max(0, ...store.custom.filter((c) => !c.deletedAt).map((c) => c.sortOrder))
      const row = {
        id: uid('cc'),
        tenantId: ctx.tenantId,
        ownerUserId: ctx.userId,
        name: input.name.trim() || 'Sans titre',
        color: input.color,
        visibility: input.visibility,
        memberUserIds: input.memberUserIds ?? [],
        sortOrder: maxOrder + 1,
        isDefault: false,
        legacyKey: null as 'personal' | 'team' | null,
        deletedAt: null,
        eventCount: 0,
      }
      store.custom.push(row)
      save(store)
      return toCustomRow(row, ctx.userId)
    },

    async patch(ctx, id, input) {
      const store = load()
      const row = store.custom.find((c) => c.id === id && !c.deletedAt)
      if (!row) throw new Error('Calendar not found')
      const mapped = toCustomRow(row, ctx.userId, ctx.membershipRole)
      if (!mapped.canEdit) throw new Error('Forbidden')
      if (input.name != null && !row.isDefault) row.name = input.name.trim() || row.name
      if (input.color != null) row.color = input.color
      if (input.visibility != null && !row.isDefault) {
        row.visibility = input.visibility
        if (input.memberUserIds) row.memberUserIds = input.memberUserIds
      } else if (input.memberUserIds && mapped.canShare) {
        row.memberUserIds = input.memberUserIds
      }
      if (input.sortOrder != null) row.sortOrder = input.sortOrder
      save(store)
      return toCustomRow(row, ctx.userId, ctx.membershipRole, store.prefs[`${ctx.userId}:${id}`])
    },

    async patchPref(ctx, sourceKey, input) {
      const store = load()
      const key = `${ctx.userId}:${sourceKey}`
      store.prefs[key] = { ...store.prefs[key], ...input }
      save(store)
    },

    async reorder(ctx, group, orderedIds) {
      const store = load()
      orderedIds.forEach((id, i) => {
        const prefKey = `${ctx.userId}:${id}`
        store.prefs[prefKey] = { ...store.prefs[prefKey], sortOrder: i }
        if (group === 'custom') {
          const row = store.custom.find((c) => c.id === id)
          if (row && (row.ownerUserId === ctx.userId || row.legacyKey === 'team')) {
            row.sortOrder = i
          }
        }
      })
      save(store)
    },

    async delete(ctx, id, mode) {
      const store = load()
      const idx = store.custom.findIndex((c) => c.id === id && !c.deletedAt)
      if (idx < 0) throw new Error('Calendar not found')
      const row = store.custom[idx]!
      const mapped = toCustomRow(row, ctx.userId, ctx.membershipRole)
      if (!mapped.canDelete) throw new Error('Forbidden')
      const count = row.eventCount
      let movedCount = 0
      let purgedCount = 0
      if (mode === 'move') {
        const personal = store.custom.find(
          (c) =>
            c.tenantId === ctx.tenantId &&
            c.ownerUserId === ctx.userId &&
            c.legacyKey === 'personal' &&
            !c.deletedAt,
        )
        if (personal) {
          personal.eventCount += count
          movedCount = count
          for (const [evId, calId] of Object.entries(store.eventCalendar)) {
            if (calId === id) store.eventCalendar[evId] = personal.id
          }
        }
        row.eventCount = 0
      } else {
        purgedCount = count
        row.eventCount = 0
        for (const [evId, calId] of Object.entries(store.eventCalendar)) {
          if (calId === id) delete store.eventCalendar[evId]
        }
      }
      row.deletedAt = new Date().toISOString()
      const undoToken = uid('undo')
      store.trash[undoToken] = {
        row: { ...row, deletedAt: null, eventCount: count },
        mode,
        expiresAt: Date.now() + 10_000,
      }
      save(store)
      return { id, mode, movedCount, purgedCount, undoToken }
    },

    async undoDelete(ctx, undoToken) {
      const store = load()
      const entry = store.trash[undoToken]
      if (!entry || entry.expiresAt < Date.now()) throw new Error('Undo expired')
      const existing = store.custom.find((c) => c.id === entry.row.id)
      if (existing) {
        existing.deletedAt = null
        existing.eventCount = entry.row.eventCount
        existing.name = entry.row.name
        existing.color = entry.row.color
      } else {
        store.custom.push({ ...entry.row, tenantId: ctx.tenantId })
      }
      delete store.trash[undoToken]
      save(store)
    },

    bindEvent(eventId, calendarId) {
      const store = load()
      store.eventCalendar[eventId] = calendarId
      const row = store.custom.find((c) => c.id === calendarId)
      if (row) row.eventCount += 1
      save(store)
    },

    getEventCalendarId(eventId) {
      return load().eventCalendar[eventId] ?? null
    },
  }
}
