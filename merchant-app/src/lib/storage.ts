// i18n-ignore-file — storage engine (quota / key names), never rendered UI copy.
import {
  getRegistryEntry,
  type LegacyKeyMigration,
  LEGACY_KEY_MIGRATIONS,
  registryPhysicalPrefix,
  STORAGE_REGISTRY,
  type StorageBackend,
  type StorageEntry,
} from '@/lib/storage-registry'

// Re-export registry types for callers migrating in a later task
export { STORAGE_REGISTRY, LEGACY_KEY_MIGRATIONS, type StorageRegistryName } from '@/lib/storage-registry'

export type StorageIdentity = {
  userId?: string | null
  tenantId?: string | null
}

type StorageEnvelope<T> = {
  v: number
  savedAt: number
  data: T
}

let identity: StorageIdentity = {}

let bootPurgeDone = false

function ensureBootPurge(): void {
  if (bootPurgeDone) return
  bootPurgeDone = true
  storagePurgeUnknownInternal()
}

const memoryCache = new Map<string, unknown | null>()
const listeners = new Map<string, Set<() => void>>()
const pendingWrites = new Map<string, { backend: StorageBackend; serialized: string }>()
let flushScheduled = false
let quotaWarned = false

const migratedLegacyKeys = new Set<string>()

export function setStorageIdentity(id: StorageIdentity): void {
  identity = {
    userId: id.userId ?? null,
    tenantId: id.tenantId ?? null,
  }
  memoryCache.clear()
}

export function getStorageIdentity(): StorageIdentity {
  return { ...identity }
}

export function physicalKey(
  entry: StorageEntry<unknown>,
  id: StorageIdentity,
  suffix?: string,
): string {
  const parts = [registryPhysicalPrefix(entry)]
  if (entry.scope === 'userWorkspace') {
    if (id.tenantId) parts.push(id.tenantId)
    if (id.userId) parts.push(id.userId)
  } else if (entry.scope === 'user') {
    if (id.userId) parts.push(id.userId)
  }
  if (suffix) parts.push(suffix)
  return parts.join(':')
}

function resolveIdentity(opts?: { identity?: StorageIdentity }): StorageIdentity {
  const id = opts?.identity ?? identity
  return {
    userId: id.userId ?? null,
    tenantId: id.tenantId ?? null,
  }
}

function storageBackend(backend: StorageBackend): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return backend === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

function readRawLocal(key: string): string | null {
  const s = storageBackend('local')
  if (!s) return null
  try {
    return s.getItem(key)
  } catch {
    return null
  }
}

function readRawSession(key: string): string | null {
  const s = storageBackend('session')
  if (!s) return null
  try {
    return s.getItem(key)
  } catch {
    return null
  }
}

function readRaw(backend: StorageBackend, key: string): string | null {
  return backend === 'local' ? readRawLocal(key) : readRawSession(key)
}

function parseJsonRaw(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return raw
  }
}

function isEnvelope(value: unknown): value is StorageEnvelope<unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const o = value as Record<string, unknown>
  return typeof o.v === 'number' && typeof o.savedAt === 'number' && 'data' in o
}

function unwrapEnvelope(
  entry: StorageEntry<unknown>,
  parsed: unknown,
): { data: unknown; savedAt: number } | null {
  if (!isEnvelope(parsed)) return null
  if (parsed.v !== entry.version) return null
  if (entry.ttlMs != null && Date.now() - parsed.savedAt > entry.ttlMs) return null
  return { data: parsed.data, savedAt: parsed.savedAt }
}

function validateData<T>(entry: StorageEntry<T>, data: unknown): T | null {
  const result = entry.schema.safeParse(data)
  return result.success ? (result.data as T) : null
}

function readEntryValue<T>(
  entry: StorageEntry<T>,
  key: string,
  backend: StorageBackend,
): T | null {
  const cached = memoryCache.get(key)
  if (cached !== undefined) {
    return cached as T | null
  }

  const raw = readRaw(backend, key)
  if (raw == null) {
    const fallback = entry.defaultValue !== undefined ? entry.defaultValue : null
    memoryCache.set(key, fallback)
    return fallback
  }

  const parsed = parseJsonRaw(raw)
  const fromEnvelope = unwrapEnvelope(entry, parsed)
  if (isEnvelope(parsed) && fromEnvelope === null) {
    removeRaw(backend, key)
    const fallback = entry.defaultValue !== undefined ? entry.defaultValue : null
    memoryCache.set(key, fallback)
    return fallback
  }
  const candidate = fromEnvelope ? fromEnvelope.data : parsed
  const value = validateData(entry, candidate)
  if (value === null) {
    removeRaw(backend, key)
    const fallback = entry.defaultValue !== undefined ? entry.defaultValue : null
    memoryCache.set(key, fallback)
    return fallback
  }

  if (!fromEnvelope) {
    writeEnvelope(entry, key, backend, value)
  }

  memoryCache.set(key, value)
  return value
}

function writeEnvelope<T>(entry: StorageEntry<T>, key: string, backend: StorageBackend, data: T): void {
  const envelope: StorageEnvelope<T> = {
    v: entry.version,
    savedAt: Date.now(),
    data,
  }
  const serialized = JSON.stringify(envelope)
  memoryCache.set(key, data)
  queueWrite(backend, key, serialized)
}

function flushPendingWrites(): void {
  if (pendingWrites.size === 0) {
    flushScheduled = false
    return
  }
  flushScheduled = false
  const batch = [...pendingWrites.entries()]
  pendingWrites.clear()
  const notified = new Set<string>()
  for (const [compound, { backend: b, serialized: ser }] of batch) {
    const physical = compound.slice(b.length + 1)
    try {
      storageBackend(b)?.setItem(physical, ser)
      notified.add(physical)
    } catch (err) {
      handleQuota(err)
    }
  }
  for (const physical of notified) {
    notifyByPrefix(physical)
  }
}

function queueWrite(backend: StorageBackend, key: string, serialized: string): void {
  pendingWrites.set(`${backend}:${key}`, { backend, serialized })
  if (flushScheduled) return
  flushScheduled = true
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(flushPendingWrites)
  } else {
    setTimeout(flushPendingWrites, 0)
  }
}

function handleQuota(err: unknown): void {
  if (quotaWarned) return
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : ''
  if (name === 'QuotaExceededError') {
    quotaWarned = true
    console.warn('[storage] QuotaExceededError — skipping write')
  }
}

function removeRaw(backend: StorageBackend, key: string): void {
  pendingWrites.delete(`${backend}:${key}`)
  memoryCache.delete(key)
  try {
    storageBackend(backend)?.removeItem(key)
  } catch {
    /* ignore */
  }
}

function notifyKey(key: string): void {
  const set = listeners.get(key)
  if (!set) return
  for (const cb of set) cb()
}

function notifyByPrefix(physical: string): void {
  notifyKey(physical)
  for (const [key, set] of listeners) {
    if (physical.startsWith(key) || key.startsWith(physical)) {
      for (const cb of set) cb()
    }
  }
}

/** Plain string in local or session (legacy auth / transition keys). */
export function storagePlainGetEither(key: string): string | null {
  ensureBootPurge()
  return readRawLocal(key) ?? readRawSession(key)
}

export function storagePlainHasInLocal(key: string): boolean {
  ensureBootPurge()
  return readRawLocal(key) !== null
}

export function storagePlainSetEither(key: string, value: string, persistLocal: boolean): void {
  ensureBootPurge()
  try {
    if (persistLocal) {
      storageBackend('local')?.setItem(key, value)
      removeRaw('session', key)
    } else {
      storageBackend('session')?.setItem(key, value)
      removeRaw('local', key)
    }
  } catch (err) {
    handleQuota(err)
  }
}

export function storagePlainRemoveEither(key: string): void {
  ensureBootPurge()
  removeRaw('local', key)
  removeRaw('session', key)
}

export function storagePlainRemove(backend: StorageBackend, key: string): void {
  ensureBootPurge()
  removeRaw(backend, key)
}

export function storagePlainWrite(backend: StorageBackend, key: string, value: string): void {
  ensureBootPurge()
  try {
    storageBackend(backend)?.setItem(key, value)
  } catch (err) {
    handleQuota(err)
  }
}

export function storageEnumerateSessionKeys(): string[] {
  ensureBootPurge()
  const store = storageBackend('session')
  if (!store) return []
  const keys: string[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k) keys.push(k)
  }
  return keys
}

export function storageEnumerateLocalKeys(): string[] {
  ensureBootPurge()
  const store = storageBackend('local')
  if (!store) return []
  const keys: string[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k) keys.push(k)
  }
  return keys
}

export function storageClearRegistryEntry(entryName: string, id?: StorageIdentity): void {
  ensureBootPurge()
  const entry = getRegistryEntry(entryName)
  if (!entry) return
  if (id) {
    clearPrefixedKeys(entry, resolveIdentity({ identity: id }))
  } else {
    clearEntryAllKeys(entry)
  }
}

export function storageGet<T>(
  name: string,
  opts?: { suffix?: string; identity?: StorageIdentity },
): T | null {
  ensureBootPurge()
  const entry = getRegistryEntry(name)
  if (!entry) return null
  const id = resolveIdentity(opts)
  const key = physicalKey(entry, id, opts?.suffix)
  return readEntryValue(entry as StorageEntry<T>, key, entry.backend)
}

export function storageSet<T>(
  name: string,
  value: T,
  opts?: { suffix?: string; identity?: StorageIdentity },
): void {
  ensureBootPurge()
  const entry = getRegistryEntry(name)
  if (!entry) return
  const parsed = validateData(entry as StorageEntry<T>, value)
  if (parsed === null) return
  const id = resolveIdentity(opts)
  const key = physicalKey(entry, id, opts?.suffix)
  writeEnvelope(entry as StorageEntry<T>, key, entry.backend, parsed)
}

export function storageRemove(
  name: string,
  opts?: { suffix?: string; identity?: StorageIdentity },
): void {
  ensureBootPurge()
  const entry = getRegistryEntry(name)
  if (!entry) return
  const id = resolveIdentity(opts)
  const key = physicalKey(entry, id, opts?.suffix)
  removeRaw(entry.backend, key)
}

export function storageSubscribe(physicalKeyOrName: string, cb: () => void): () => void {
  const subscribeKey = physicalKeyOrName.startsWith('erp.')
    ? physicalKeyOrName
    : (() => {
        const entry = getRegistryEntry(physicalKeyOrName)
        return entry ? registryPhysicalPrefix(entry) : physicalKeyOrName
      })()

  let set = listeners.get(subscribeKey)
  if (!set) {
    set = new Set()
    listeners.set(subscribeKey, set)
  }
  set.add(cb)

  const onStorage = (event: StorageEvent) => {
    if (!event.key) return
    if (event.key === subscribeKey || event.key.startsWith(`${subscribeKey}:`)) {
      memoryCache.delete(event.key)
      cb()
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }

  return () => {
    set?.delete(cb)
    if (set && set.size === 0) listeners.delete(subscribeKey)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
    }
  }
}

function matchesLegacy(key: string, migration: LegacyKeyMigration): boolean {
  if (typeof migration.pattern === 'string') return migration.pattern === key
  return migration.pattern.test(key)
}

function identityFromLegacyKey(key: string, migration: LegacyKeyMigration): StorageIdentity {
  const pattern =
    typeof migration.pattern === 'string'
      ? new RegExp(`^${migration.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
      : migration.pattern
  const named =
    /^erp-sidebar-collapsed:(?<userId>[^:]+)$/.exec(key) ??
    /^kpiPeriod:(?<userId>[^:]+)$/.exec(key) ??
    /^erp_prepare_print_v1:(?<userId>[^:]+)$/.exec(key) ??
    pattern.exec(key)
  if (!named?.groups) return {}
  const g = named.groups as Record<string, string | undefined>
  return {
    tenantId: g.tenant ?? g.tenantId ?? null,
    userId: g.userId ?? null,
  }
}

function migrateLegacyKey(
  backend: StorageBackend,
  legacyKey: string,
  migration: LegacyKeyMigration,
): void {
  const mark = `${backend}:${legacyKey}`
  if (migratedLegacyKeys.has(mark)) return
  migratedLegacyKeys.add(mark)

  const entry = getRegistryEntry(migration.entryName)
  if (!entry) return

  if (migration.drop) {
    removeRaw(backend, legacyKey)
    return
  }

  const raw = readRaw(backend, legacyKey)
  if (raw == null) return

  const id = identityFromLegacyKey(legacyKey, migration)
  const suffix = migration.suffixFromKey?.(legacyKey)
  const newKey = physicalKey(entry, id, suffix)

  const existing = readRaw(entry.backend, newKey)
  if (existing != null) {
    removeRaw(backend, legacyKey)
    return
  }

  let data: unknown = parseJsonRaw(raw)
  if (migration.parseRaw) {
    const custom = migration.parseRaw(raw)
    if (custom === undefined) {
      removeRaw(backend, legacyKey)
      return
    }
    data = custom
  }

  const validated = validateData(entry, data)
  if (validated === null) {
    removeRaw(backend, legacyKey)
    return
  }

  writeEnvelope(entry, newKey, entry.backend, validated)
  removeRaw(backend, legacyKey)
}

function isKnownRegistryPhysicalKey(key: string): boolean {
  for (const entry of Object.values(STORAGE_REGISTRY)) {
    const prefix = `${registryPhysicalPrefix(entry)}`
    if (key === prefix || key.startsWith(`${prefix}:`)) return true
  }
  return false
}

function isLegacyKey(key: string): boolean {
  return LEGACY_KEY_MIGRATIONS.some((m) => matchesLegacy(key, m))
}

function parseRegistryKey(key: string): { name: string; version: number; rest: string } | null {
  const match = /^erp\.([^.]+)\.v(\d+)(?::(.*))?$/.exec(key)
  if (!match) return null
  return { name: match[1], version: Number(match[2]), rest: match[3] ?? '' }
}

function purgeStaleVersions(backend: StorageBackend, store: Storage): void {
  const versionsByName = new Map<string, { version: number; entry: StorageEntry<unknown> }>()
  for (const entry of Object.values(STORAGE_REGISTRY)) {
    const prev = versionsByName.get(entry.name)
    if (!prev || entry.version > prev.version) {
      versionsByName.set(entry.name, { version: entry.version, entry })
    }
  }

  const keys: string[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k) keys.push(k)
  }

  for (const key of keys) {
    const parsed = parseRegistryKey(key)
    if (!parsed) continue
    const current = versionsByName.get(parsed.name)
    if (!current) {
      removeRaw(backend, key)
      continue
    }
    if (parsed.version < current.version) {
      removeRaw(backend, key)
    }
  }
}

function storagePurgeUnknownInternal(): void {
  for (const backend of ['local', 'session'] as const) {
    const store = storageBackend(backend)
    if (!store) continue

    const keys: string[] = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k) keys.push(k)
    }

    for (const key of keys) {
      for (const migration of LEGACY_KEY_MIGRATIONS) {
        if (matchesLegacy(key, migration)) {
          migrateLegacyKey(backend, key, migration)
        }
      }
    }

    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (!key) continue
      if (isKnownRegistryPhysicalKey(key)) continue
      if (isLegacyKey(key)) continue
      if (key.startsWith('erp_access_token') || key.startsWith('erp_refresh_token')) continue
      if (key === 'erp_auth_user') continue
      if (key.startsWith('erp.')) {
        removeRaw(backend, key)
      }
    }

    purgeStaleVersions(backend, store)
  }
  flushPendingWrites()
  memoryCache.clear()
}

export function storagePurgeUnknown(): void {
  ensureBootPurge()
}

export function storageClearScope(
  scope: 'user' | 'userWorkspace' | 'all',
  id?: StorageIdentity,
): void {
  ensureBootPurge()
  const resolved = resolveIdentity({ identity: id })
  for (const entry of Object.values(STORAGE_REGISTRY)) {
    if (scope === 'user') {
      if (entry.scope !== 'user' || !resolved.userId) continue
      removeRaw(entry.backend, physicalKey(entry, resolved))
      continue
    }
    if (scope === 'userWorkspace') {
      if (entry.scope !== 'userWorkspace' || !resolved.userId || !resolved.tenantId) continue
      clearPrefixedKeys(entry, resolved)
      continue
    }

    if (entry.scope === 'device') {
      clearEntryAllKeys(entry)
    } else if (entry.scope === 'user') {
      if (!resolved.userId) continue
      removeRaw(entry.backend, physicalKey(entry, resolved))
    } else if (entry.scope === 'userWorkspace') {
      if (!resolved.userId || !resolved.tenantId) continue
      clearPrefixedKeys(entry, resolved)
    }
  }
}

function clearEntryAllKeys(entry: StorageEntry<unknown>): void {
  const store = storageBackend(entry.backend)
  if (!store) return
  const prefix = registryPhysicalPrefix(entry)
  const keys: string[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k && (k === prefix || k.startsWith(`${prefix}:`))) keys.push(k)
  }
  for (const k of keys) removeRaw(entry.backend, k)
}

function clearPrefixedKeys(entry: StorageEntry<unknown>, id: StorageIdentity): void {
  const store = storageBackend(entry.backend)
  if (!store) return
  const base = physicalKey(entry, id)
  const keys: string[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k && (k === base || k.startsWith(`${base}:`))) keys.push(k)
  }
  for (const k of keys) removeRaw(entry.backend, k)
}

/** @internal Vitest only */
export function __storageTestReset(): void {
  identity = {}
  bootPurgeDone = false
  memoryCache.clear()
  listeners.clear()
  pendingWrites.clear()
  flushScheduled = false
  quotaWarned = false
  migratedLegacyKeys.clear()
}

/** @internal Vitest only — flush coalesced writes synchronously */
export function __storageFlushPending(): void {
  flushPendingWrites()
}