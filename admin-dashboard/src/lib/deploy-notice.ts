import { getApiFetchBase } from '@/lib/api-base'

export const DEPLOY_NOTICE_TTL_MS = 10 * 60 * 1000

export type DeployNoticeSnapshot = {
  deploying: boolean
  startedAt: string | null
}

type Listener = () => void

let deploying = false
let startedAt: string | null = null
let expireTimer: number | null = null
let source: EventSource | null = null
let started = false
const listeners = new Set<Listener>()

function notify() {
  for (const cb of listeners) {
    try {
      cb()
    } catch {
      /* ignore */
    }
  }
}

function remainingMs(): number {
  if (!deploying) return 0
  const startedMs = startedAt ? Date.parse(startedAt) : Date.now()
  const origin = Number.isFinite(startedMs) ? startedMs : Date.now()
  return Math.max(0, DEPLOY_NOTICE_TTL_MS - (Date.now() - origin))
}

function armExpiry() {
  if (typeof window === 'undefined') return
  if (expireTimer != null) {
    window.clearTimeout(expireTimer)
    expireTimer = null
  }
  if (!deploying) return
  expireTimer = window.setTimeout(() => {
    expireTimer = null
    applySnapshot({ deploying: false, startedAt: null })
  }, remainingMs() + 25)
}

function applySnapshot(next: DeployNoticeSnapshot) {
  const nextDeploying = Boolean(next.deploying) && remainingFrom(next) > 0
  const nextStarted = nextDeploying ? next.startedAt : null
  if (deploying === nextDeploying && startedAt === nextStarted) return
  deploying = nextDeploying
  startedAt = nextStarted
  armExpiry()
  notify()
}

function remainingFrom(next: DeployNoticeSnapshot): number {
  if (!next.deploying) return 0
  const startedMs = next.startedAt ? Date.parse(next.startedAt) : Date.now()
  const origin = Number.isFinite(startedMs) ? startedMs : Date.now()
  return Math.max(0, DEPLOY_NOTICE_TTL_MS - (Date.now() - origin))
}

export function isDeployNoticeVisible(): boolean {
  return deploying && remainingMs() > 0
}

export function subscribeDeployNotice(cb: Listener): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

function streamUrl(): string {
  return `${getApiFetchBase().replace(/\/$/, '')}/deploy-notice/stream`
}

function statusUrl(): string {
  return `${getApiFetchBase().replace(/\/$/, '')}/deploy-notice`
}

async function catchUp() {
  try {
    const res = await fetch(statusUrl(), {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return
    const body = (await res.json().catch(() => null)) as DeployNoticeSnapshot | null
    if (body && typeof body === 'object') applySnapshot(body)
  } catch {
    /* API restarting — keep the current banner until SSE or the 10 min safety. */
  }
}

function openStream() {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return
  if (source) return
  const es = new EventSource(streamUrl())
  source = es
  es.addEventListener('deploy', (ev) => {
    try {
      const body = JSON.parse((ev as MessageEvent).data) as DeployNoticeSnapshot
      applySnapshot(body)
    } catch {
      /* ignore malformed frames */
    }
  })
  es.onerror = () => {
    es.close()
    if (source === es) source = null
    window.setTimeout(() => {
      if (!started) return
      void catchUp()
      openStream()
    }, 1500)
  }
}

/** Open the deploy SSE once per tab. Safe to call from AdminShell on mount. */
export function startDeployNoticeWatch() {
  if (started) return
  started = true
  void catchUp()
  openStream()
}
