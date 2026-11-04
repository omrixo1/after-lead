import { Injectable } from '@nestjs/common'

const TTL_MS = 60_000

type Entry<T> = { at: number; value: T }

/**
 * In-memory TTL cache for hot tenant metadata (settings, stages, effective permissions).
 * Invalidate on write paths via invalidateTenant / invalidateUser.
 */
@Injectable()
export class TenantMetaCacheService {
  private readonly byKey = new Map<string, Entry<unknown>>()

  get<T>(key: string): T | null {
    const hit = this.byKey.get(key)
    if (!hit) return null
    if (Date.now() - hit.at >= TTL_MS) {
      this.byKey.delete(key)
      return null
    }
    return hit.value as T
  }

  set<T>(key: string, value: T): void {
    this.byKey.set(key, { at: Date.now(), value })
    if (this.byKey.size > 5_000) this.evictExpired()
  }

  async getOrSet<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const hit = this.get<T>(key)
    if (hit !== null) return hit
    const value = await loader()
    this.set(key, value)
    return value
  }

  invalidateTenant(tenantId: string): void {
    const needle = `:${tenantId}:`
    const prefix = `${tenantId}:`
    for (const key of [...this.byKey.keys()]) {
      if (key.startsWith(prefix) || key.includes(needle)) this.byKey.delete(key)
    }
  }

  invalidateUser(userId: string): void {
    const needle = `:${userId}`
    for (const key of [...this.byKey.keys()]) {
      if (key.endsWith(needle) || key.includes(`:${userId}:`)) this.byKey.delete(key)
    }
  }

  invalidatePrefix(prefix: string): void {
    for (const key of [...this.byKey.keys()]) {
      if (key.startsWith(prefix)) this.byKey.delete(key)
    }
  }

  clear(): void {
    this.byKey.clear()
  }

  static settingsKey(tenantId: string) {
    return `settings:${tenantId}`
  }

  static stagesKey(tenantId: string) {
    return `stages:${tenantId}`
  }

  static permissionsKey(tenantId: string, userId: string) {
    return `perms:${tenantId}:${userId}`
  }

  static aiStatusKey(tenantId: string | null | undefined) {
    return `aiStatus:${tenantId ?? '_'}`
  }

  private evictExpired(): void {
    const now = Date.now()
    for (const [k, v] of this.byKey) {
      if (now - v.at >= TTL_MS) this.byKey.delete(k)
    }
  }
}
