import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { timingSafeEqual } from 'crypto'

import { Injectable, Logger, OnModuleInit } from '@nestjs/common'

export const DEPLOY_NOTICE_TTL_MS = 10 * 60 * 1000

export type DeployNoticeEvent = 'deploy_started' | 'deploy_finished'

export type DeployNoticeSnapshot = {
  deploying: boolean
  startedAt: string | null
  event: DeployNoticeEvent | null
}

type Listener = (snapshot: DeployNoticeSnapshot) => void

type NoticeFile = {
  event?: string
  at?: string
}

@Injectable()
export class DeployNoticeService implements OnModuleInit {
  private readonly log = new Logger(DeployNoticeService.name)
  private snapshotState: DeployNoticeSnapshot = {
    deploying: false,
    startedAt: null,
    event: null,
  }
  private readonly listeners = new Set<Listener>()
  private expireTimer: ReturnType<typeof setTimeout> | null = null

  onModuleInit() {
    this.snapshotState = this.readSnapshotFromDisk()
    this.armExpiry()
  }

  snapshot(): DeployNoticeSnapshot {
    this.refreshFromDisk()
    this.expireIfStale()
    return this.snapshotState
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  tokenConfigured(): boolean {
    return Boolean(process.env.DEPLOY_NOTICE_TOKEN?.trim())
  }

  tokenMatches(candidate: string | undefined): boolean {
    const expected = process.env.DEPLOY_NOTICE_TOKEN?.trim() ?? ''
    const got = candidate?.trim() ?? ''
    if (!expected || !got) return false
    const a = Buffer.from(got)
    const b = Buffer.from(expected)
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  }

  apply(event: DeployNoticeEvent): DeployNoticeSnapshot {
    const at = new Date().toISOString()
    if (event === 'deploy_started') {
      this.snapshotState = { deploying: true, startedAt: at, event }
    } else {
      this.snapshotState = { deploying: false, startedAt: null, event }
    }
    this.writeSnapshotToDisk(this.snapshotState, at)
    this.armExpiry()
    this.emit()
    return this.snapshotState
  }

  private expireIfStale() {
    if (!this.snapshotState.deploying || !this.snapshotState.startedAt) return
    const started = Date.parse(this.snapshotState.startedAt)
    if (!Number.isFinite(started) || Date.now() - started < DEPLOY_NOTICE_TTL_MS) return
    this.snapshotState = { deploying: false, startedAt: null, event: 'deploy_finished' }
    this.writeSnapshotToDisk(this.snapshotState, new Date().toISOString())
    this.emit()
  }

  /** Host file is written at deploy end even if the HTTP hook cannot reach this process. */
  private refreshFromDisk() {
    const fromDisk = this.readSnapshotFromDisk()
    if (fromDisk.event == null) return
    if (
      fromDisk.deploying === this.snapshotState.deploying &&
      fromDisk.startedAt === this.snapshotState.startedAt &&
      fromDisk.event === this.snapshotState.event
    ) {
      return
    }
    this.snapshotState = fromDisk
    this.armExpiry()
    this.emit()
  }

  private armExpiry() {
    if (this.expireTimer) {
      clearTimeout(this.expireTimer)
      this.expireTimer = null
    }
    if (!this.snapshotState.deploying || !this.snapshotState.startedAt) return
    const started = Date.parse(this.snapshotState.startedAt)
    const wait = Number.isFinite(started)
      ? Math.max(0, DEPLOY_NOTICE_TTL_MS - (Date.now() - started))
      : DEPLOY_NOTICE_TTL_MS
    this.expireTimer = setTimeout(() => {
      this.expireTimer = null
      this.expireIfStale()
    }, wait + 25)
    this.expireTimer.unref?.()
  }

  private emit() {
    const snap = this.snapshotState
    for (const listener of this.listeners) {
      try {
        listener(snap)
      } catch {
        /* ignore subscriber errors */
      }
    }
  }

  private readSnapshotFromDisk(): DeployNoticeSnapshot {
    for (const path of noticeReadPaths()) {
      try {
        const raw = readFileSync(path, 'utf8').trim()
        if (!raw) continue
        const parsed = JSON.parse(raw) as NoticeFile
        if (parsed.event === 'deploy_started' && parsed.at) {
          const started = Date.parse(parsed.at)
          if (Number.isFinite(started) && Date.now() - started < DEPLOY_NOTICE_TTL_MS) {
            return { deploying: true, startedAt: parsed.at, event: 'deploy_started' }
          }
        }
        if (parsed.event === 'deploy_finished') {
          return { deploying: false, startedAt: null, event: 'deploy_finished' }
        }
      } catch {
        // Missing or unreadable file is normal outside a deploy.
      }
    }
    return { deploying: false, startedAt: null, event: null }
  }

  private writeSnapshotToDisk(snapshot: DeployNoticeSnapshot, at: string) {
    const path = noticeWritePath()
    const body =
      snapshot.deploying && snapshot.startedAt
        ? { event: 'deploy_started', at: snapshot.startedAt }
        : { event: 'deploy_finished', at }
    try {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `${JSON.stringify(body)}\n`, 'utf8')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.log.warn(`Could not persist deploy notice: ${message}`)
    }
  }
}

function noticeReadPaths(): string[] {
  return [
    process.env.DEPLOY_NOTICE_FILE,
    '/app/DEPLOY_NOTICE',
    '/var/www/after-lead/DEPLOY_NOTICE',
    join(process.cwd(), 'DEPLOY_NOTICE'),
  ].filter((path): path is string => Boolean(path))
}

function noticeWritePath(): string {
  if (process.env.DEPLOY_NOTICE_FILE?.trim()) return process.env.DEPLOY_NOTICE_FILE.trim()
  if (existsSync('/app')) return '/app/DEPLOY_NOTICE'
  return join(process.cwd(), 'DEPLOY_NOTICE')
}
