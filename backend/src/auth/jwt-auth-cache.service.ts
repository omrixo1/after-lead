import { Injectable } from '@nestjs/common'

import type { JwtPayloadUser } from './strategies/jwt.strategy'

/** 30s in-memory cache per session id — avoids 1 SQL on every authenticated request. */
const DEFAULT_TTL_MS = 30_000

type CacheEntry = { at: number; value: JwtPayloadUser }
type MeCacheEntry = { at: number; value: Record<string, unknown> }

/**
 * Cache court de validation JWT. Doit être invalidé dès qu’un événement de sécurité
 * bump `tokenVersion`, révoque une session, ou change membership/rôle.
 */
@Injectable()
export class JwtAuthCacheService {
  private readonly cache = new Map<string, CacheEntry>()
  private readonly meCache = new Map<string, MeCacheEntry>()
  private readonly ttlMs = DEFAULT_TTL_MS

  static cacheKey(payload: {
    sub: string
    sid: string
    tokenVersion: number
    aud: string
    tenantId?: string | null
  }): string {
    return `${payload.sub}:${payload.sid}:${payload.tokenVersion}:${payload.aud}:${payload.tenantId ?? ''}`
  }

  get(key: string): JwtPayloadUser | null {
    const hit = this.cache.get(key)
    if (!hit) return null
    if (Date.now() - hit.at >= this.ttlMs) {
      this.cache.delete(key)
      return null
    }
    return hit.value
  }

  set(key: string, value: JwtPayloadUser): void {
    this.cache.set(key, { at: Date.now(), value })
    if (this.cache.size > 2000) this.evictExpired()
  }

  static meKey(userId: string, tenantId?: string | null, sessionId?: string): string {
    return `${userId}:${tenantId ?? ''}:${sessionId ?? ''}`
  }

  getMe(userId: string, tenantId?: string | null, sessionId?: string): Record<string, unknown> | null {
    const key = JwtAuthCacheService.meKey(userId, tenantId, sessionId)
    const hit = this.meCache.get(key)
    if (!hit) return null
    if (Date.now() - hit.at >= this.ttlMs) {
      this.meCache.delete(key)
      return null
    }
    return hit.value
  }

  setMe(userId: string, tenantId: string | null | undefined, sessionId: string | undefined, value: Record<string, unknown>): void {
    this.meCache.set(JwtAuthCacheService.meKey(userId, tenantId, sessionId), { at: Date.now(), value })
    if (this.meCache.size > 2000) this.evictExpired()
  }

  /** Invalide toutes les entrées d’un utilisateur (disable, rôle, logout, tokenVersion++). */
  invalidateUser(userId: string): void {
    const prefix = `${userId}:`
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key)
    }
    for (const key of this.meCache.keys()) {
      if (key.startsWith(prefix)) this.meCache.delete(key)
    }
  }

  invalidateSession(userId: string, sessionId: string): void {
    const needle = `${userId}:${sessionId}:`
    for (const key of this.cache.keys()) {
      if (key.startsWith(needle)) this.cache.delete(key)
    }
    const meNeedle = `${userId}:`
    for (const key of this.meCache.keys()) {
      if (key.startsWith(meNeedle) && key.endsWith(`:${sessionId}`)) this.meCache.delete(key)
    }
  }

  clear(): void {
    this.cache.clear()
    this.meCache.clear()
  }

  /** Test helper */
  size(): number {
    return this.cache.size
  }

  private evictExpired(): void {
    const now = Date.now()
    for (const [k, v] of this.cache) {
      if (now - v.at > this.ttlMs) this.cache.delete(k)
    }
    for (const [k, v] of this.meCache) {
      if (now - v.at > this.ttlMs) this.meCache.delete(k)
    }
  }
}
