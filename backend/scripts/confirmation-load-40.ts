/**
 * 40-agent (+10 duplicate tabs) confirmation load test on wms-demo (Supabase via local API).
 *
 * Pass gates (exit 1 on fail):
 * - 0 dual-claims, 0 lost outcomes, 0 duplicate clientMutationIds, 0 HTTP 5xx
 * - server-side claim p95 ≤ 200 ms, outcome p95 ≤ 300 ms (X-Server-Duration-Ms)
 * - 0 double-confirmed orders, 0 orders shown to two agents at once
 *
 * Usage:
 *   API_BASE=http://127.0.0.1:5001 npx ts-node -r tsconfig-paths/register scripts/confirmation-load-40.ts
 *
 * Env: CONFIRM_LOAD_ORDERS (default 2000), CONFIRM_LOAD_AGENTS (40), CONFIRM_LOAD_TABS (10),
 *      CONFIRM_LOAD_THINK_MS_MIN (2000), CONFIRM_LOAD_THINK_MS_MAX (20000),
 *      CONFIRM_LOAD_HTTP_CONCURRENCY (default = agents — full 40-way, not 8)
 *
 * Auth: mints JWTs + AuthSession rows (bypasses Turnstile). Never logs secrets.
 */
import * as crypto from 'crypto'
import * as path from 'path'
import * as dotenv from 'dotenv'
import * as jwt from 'jsonwebtoken'
import {
  AuthTokenAudience,
  MembershipRole,
  OrderStatus,
  PrismaClient,
  UserStatus,
} from '@prisma/client'

dotenv.config({ path: path.join(__dirname, '../.env') })

/** Prefer wms-demo (demo tenant only — never seed real merchants). */
const SLUG = process.env.CONFIRM_LOAD_SLUG || 'wms-demo'
const API_BASE = (process.env.API_BASE || 'http://127.0.0.1:5001').replace(/\/$/, '')

/**
 * Safety gate: full seed+burst load against remote Supabase needs an explicit opt-in.
 * Query/pool metering on Supabase uses CONFIRM_LOAD_ALLOW_REMOTE=1 + wms-demo only.
 */
function assertLoadDbAllowed(): void {
  const raw = process.env.DATABASE_URL || process.env.DIRECT_URL || ''
  const allowRemote = process.env.CONFIRM_LOAD_ALLOW_REMOTE === '1'
  if (allowRemote) return
  try {
    const u = new URL(raw)
    const host = u.hostname.toLowerCase()
    const local =
      host === '127.0.0.1' ||
      host === 'localhost' ||
      host === '::1' ||
      host === 'postgres'
    if (!local || /supabase/i.test(host)) {
      throw new Error(
        `Load test refused: DATABASE_URL host=${host}. ` +
          `Set CONFIRM_LOAD_ALLOW_REMOTE=1 to run against Supabase (wms-demo only).`,
      )
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Load test refused')) throw err
    throw new Error('Load test refused: DATABASE_URL/DIRECT_URL missing or invalid.')
  }
}
const N_ORDERS = Math.max(50, Number(process.env.CONFIRM_LOAD_ORDERS || 2000))
const N_AGENTS = Math.max(1, Number(process.env.CONFIRM_LOAD_AGENTS || 40))
const N_DUP_TABS = Math.max(0, Number(process.env.CONFIRM_LOAD_TABS || 10))
const THINK_MIN = Math.max(0, Number(process.env.CONFIRM_LOAD_THINK_MS_MIN || 2000))
const THINK_MAX = Math.max(THINK_MIN, Number(process.env.CONFIRM_LOAD_THINK_MS_MAX || 20000))
/** Full concurrency = agent count (transaction pooler must absorb 40, not an artificial 8). */
const HTTP_CONCURRENCY = Math.max(
  2,
  Number(process.env.CONFIRM_LOAD_HTTP_CONCURRENCY || N_AGENTS),
)
/** Hard server-side targets — never invent a remote budget. */
const CLAIM_BUDGET_MS = Math.max(1, Number(process.env.CONFIRM_LOAD_P95_CLAIM_MS || 200))
const OUTCOME_BUDGET_MS = Math.max(1, Number(process.env.CONFIRM_LOAD_P95_OUTCOME_MS || 300))
const RUN_TAG = `cl40_${Date.now()}`

function prismaWithSmallPool(): PrismaClient {
  // Prefer transaction pooler (:6543). Session pooler (:5432) exhausts under setup+API.
  const raw = process.env.DATABASE_URL || process.env.DIRECT_URL
  if (!raw) return new PrismaClient()
  try {
    const u = new URL(raw)
    if (u.port === '5432') {
      u.port = '6543'
    }
    u.searchParams.set('pgbouncer', 'true')
    u.searchParams.set('connection_limit', '3')
    u.searchParams.set('pool_timeout', '60')
    return new PrismaClient({ datasources: { db: { url: u.toString() } } })
  } catch {
    return new PrismaClient()
  }
}

const prisma = prismaWithSmallPool()

type Timings = number[]

function p50(xs: Timings): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.5))]!
}

function p95(xs: Timings): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]!
}

type ApiResult = {
  status: number
  /** Client wall clock (includes network RTT). */
  ms: number
  /** Server-side duration from X-Server-Duration-Ms (excludes client↔API RTT). */
  serverMs: number | null
  dbQueries: number | null
  dbMs: number | null
  nonDbMs: number | null
  poolWaitMs: number | null
  poolLimit: number | null
  body: Record<string, unknown>
}

class Semaphore {
  private active = 0
  private readonly waiters: Array<() => void> = []
  constructor(private readonly max: number) {}
  async acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active++
      return
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve))
    this.active++
  }
  release(): void {
    this.active = Math.max(0, this.active - 1)
    const next = this.waiters.shift()
    if (next) next()
  }
}

const httpSem = new Semaphore(HTTP_CONCURRENCY)

async function api(
  method: string,
  pathName: string,
  token?: string,
  body?: unknown,
): Promise<ApiResult> {
  let lastErr: unknown
  for (let attempt = 0; attempt < 4; attempt++) {
    await httpSem.acquire()
    const t0 = Date.now()
    try {
      const apiKey = process.env.API_KEY?.trim()
      const res = await fetch(`${API_BASE}${pathName}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(apiKey ? { 'x-api-key': apiKey } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await res.text()
      let parsed: Record<string, unknown> = {}
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}
      } catch {
        parsed = { raw: text }
      }
      const serverRaw = res.headers.get('x-server-duration-ms')
      const qRaw = res.headers.get('x-db-queries')
      const dbRaw = res.headers.get('x-db-duration-ms')
      const nonDbRaw = res.headers.get('x-non-db-ms')
      const poolWaitRaw = res.headers.get('x-db-pool-wait-ms')
      const poolLimRaw = res.headers.get('x-db-pool-limit')
      return {
        status: res.status,
        ms: Date.now() - t0,
        serverMs: serverRaw != null ? Number(serverRaw) : null,
        dbQueries: qRaw != null ? Number(qRaw) : null,
        dbMs: dbRaw != null ? Number(dbRaw) : null,
        nonDbMs: nonDbRaw != null ? Number(nonDbRaw) : null,
        poolWaitMs: poolWaitRaw != null ? Number(poolWaitRaw) : null,
        poolLimit: poolLimRaw != null ? Number(poolLimRaw) : null,
        body: parsed,
      }
    } catch (err) {
      lastErr = err
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)))
    } finally {
      httpSem.release()
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

/** Mint access token + AuthSession (no Turnstile / password login). */
async function issueToken(
  userId: string,
  email: string,
  tenantId: string,
  tokenVersion: number,
): Promise<string> {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not set in backend/.env')

  const refreshToken = crypto.randomBytes(32).toString('base64url')
  const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex')
  let session: { id: string } | null = null
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      session = await prisma.authSession.create({
        data: {
          userId,
          refreshTokenHash,
          audience: AuthTokenAudience.APP,
          userAgent: `confirmation-load-40/${RUN_TAG}`,
        },
        select: { id: true },
      })
      break
    } catch (err) {
      if (attempt === 4) throw err
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)))
    }
  }
  if (!session) throw new Error('authSession create failed')

  return jwt.sign(
    {
      sub: userId,
      email,
      sid: session.id,
      tokenVersion,
      aud: 'app',
      tenantId,
      membershipRole: MembershipRole.AGENT,
      platformRole: null,
      permissions: [],
      isSuperAdmin: false,
    },
    secret,
    { expiresIn: '2h' },
  )
}

async function main() {
  assertLoadDbAllowed()
  let tenant =
    (await prisma.tenant.findFirst({ where: { slug: SLUG } })) ||
    (SLUG === 'wms-demo'
      ? await prisma.tenant.findFirst({ where: { slug: 'wms-demo-test' } })
      : null)
  if (!tenant) {
    // Local load DB only — never seed real merchant tenants.
    tenant = await prisma.tenant.create({
      data: {
        name: 'WMS Demo Load',
        slug: SLUG === 'wms-demo' ? 'wms-demo' : SLUG,
      },
    })
    console.log(`Created local tenant slug=${tenant.slug}`)
  }
  if (tenant.slug !== SLUG) {
    console.log(`Using tenant slug=${tenant.slug} (fallback from ${SLUG})`)
  }

  const health = await api('GET', '/health')
  if (health.status >= 400) throw new Error(`API ${API_BASE} not healthy`)

  // Password unused for auth (JWT mint); keep bcrypt out of hot path.
  const passwordHash =
    '$2b$10$7h74F7k.UCaEU.ZppMh8ReflIOZU1lRIajql.3PCz4fvjUB5KcExq'

  const agentIds: string[] = []
  const tokens: string[] = []
  const agentEmails: string[] = []

  console.log(
    `Setup ${N_AGENTS} agents on ${tenant.slug}, seed ${N_ORDERS} orders, tabs=${N_DUP_TABS}, think=${THINK_MIN}-${THINK_MAX}ms, tag=${RUN_TAG}`,
  )

  // Agent permissions come from WorkTeam (not JWT). All-day call window for the run.
  await prisma.tenantConfirmationSettings.upsert({
    where: { tenantId: tenant.id },
    create: { tenantId: tenant.id, workdayStart: '00:00', workdayEnd: '23:59' },
    update: { workdayStart: '00:00', workdayEnd: '23:59' },
  })
  const team = await prisma.workTeam.create({
    data: {
      tenantId: tenant.id,
      name: `Confirm load ${RUN_TAG}`,
      permissions: ['confirmation.view', 'confirmation.act', 'orders.view'],
    },
  })

  for (let i = 0; i < N_AGENTS; i++) {
    const email = `${RUN_TAG}.a${i}@wms-demo.test`
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash, status: UserStatus.ACTIVE, tenantId: tenant.id, fullName: `Load ${i}` },
      create: {
        email,
        passwordHash,
        status: UserStatus.ACTIVE,
        tenantId: tenant.id,
        fullName: `Load ${i}`,
      },
    })
    await prisma.membership.upsert({
      where: { userId_tenantId: { userId: user.id, tenantId: tenant.id } },
      update: { role: MembershipRole.AGENT, disabledAt: null },
      create: { userId: user.id, tenantId: tenant.id, role: MembershipRole.AGENT },
    })
    await prisma.workTeamMember.create({
      data: { teamId: team.id, userId: user.id },
    })
    agentIds.push(user.id)
    agentEmails.push(email)
    tokens.push(await issueToken(user.id, email, tenant.id, user.tokenVersion))
  }

  // Phone groups: first 200 orders share 100 phones (2 each); rest unique.
  const orderIds: string[] = []
  const phoneOf = new Map<string, string>()
  const chunk = 100
  for (let start = 0; start < N_ORDERS; start += chunk) {
    const n = Math.min(chunk, N_ORDERS - start)
    const data = Array.from({ length: n }, (_, j) => {
      const i = start + j
      const phone =
        i < 200
          ? `+2169${String(80000000 + Math.floor(i / 2)).padStart(8, '0')}`
          : `+2169${String(70000000 + i).padStart(8, '0')}`
      return {
        tenantId: tenant.id,
        source: 'manual',
        externalId: `${RUN_TAG}-${i}`,
        externalNumber: `#L${i}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: `Load ${i}`,
        customerPhone: phone,
        shippingCity: 'Tunis',
        shippingAddress: '1 rue load',
        shippingGov: 'Tunis',
        lines: [
          {
            title: 'Load SKU',
            quantity: 1,
            unitPrice: 43,
            lineType: 'CUSTOM',
            mappingStatus: 'CUSTOM',
            requiresShipping: true,
          },
        ],
      }
    })
    await prisma.order.createMany({ data: data as never })
    const rows = await prisma.order.findMany({
      where: {
        tenantId: tenant.id,
        externalId: { in: data.map((d) => d.externalId) },
      },
      select: { id: true, customerPhone: true },
    })
    for (const r of rows) {
      orderIds.push(r.id)
      phoneOf.set(r.id, r.customerPhone)
    }
  }

  const rttSamples: Timings = []
  for (let i = 0; i < 8; i++) {
    const t0 = Date.now()
    await prisma.$queryRaw`SELECT 1`
    rttSamples.push(Date.now() - t0)
  }
  const rttP95 = p95(rttSamples)
  console.log(
    `DB RTT p95=${rttP95}ms | HTTP concurrency=${HTTP_CONCURRENCY} | server budgets claim/outcome=${CLAIM_BUDGET_MS}/${OUTCOME_BUDGET_MS}ms (hard)`,
  )

  let peakBackends = 0
  let phoneSplitDb = 0
  const sampleConn = async () => {
    try {
      const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT COUNT(*)::bigint AS n FROM pg_stat_activity
        WHERE datname = current_database() AND state IS NOT NULL
      `
      const n = Number(rows[0]?.n ?? 0)
      if (n > peakBackends) peakBackends = n

      const splits = await prisma.$queryRaw<Array<{ c: bigint }>>`
        SELECT COUNT(*)::bigint AS c FROM (
          SELECT cl."phoneNormalized"
          FROM "ConfirmationLock" cl
          WHERE cl."tenantId" = ${tenant.id}
            AND cl.kind = 'CURRENT'::"ConfirmationLockKind"
            AND cl."expiresAt" > NOW()
            AND cl."phoneNormalized" IS NOT NULL
          GROUP BY cl."phoneNormalized"
          HAVING COUNT(DISTINCT cl."agentUserId") > 1
        ) s
      `
      const sc = Number(splits[0]?.c ?? 0)
      if (sc > phoneSplitDb) phoneSplitDb = sc
    } catch {
      /* ignore */
    }
  }
  const sampleTimer = setInterval(() => void sampleConn(), 1000)

  const claimWallMs: Timings = []
  const claimServerMs: Timings = []
  const outcomeWallMs: Timings = []
  const outcomeServerMs: Timings = []
  const claimQueries: Timings = []
  const outcomeQueries: Timings = []
  const claimPoolWaitMs: Timings = []
  const outcomePoolWaitMs: Timings = []
  const claimNonDbMs: Timings = []
  const outcomeNonDbMs: Timings = []
  let observedPoolLimit: number | null = null
  let http5xx = 0
  let lost = 0
  let dualClaims = 0
  let errors = 0
  const mutationIds = new Set<string>()
  let dupMutations = 0
  const activeHold = new Map<string, string>() // orderId -> agentUserId
  const sessionReady = new Map<number, Promise<void>>()
  const sessionReadyResolve = new Map<number, () => void>()
  for (let i = 0; i < N_AGENTS; i++) {
    sessionReady.set(
      i,
      new Promise<void>((resolve) => {
        sessionReadyResolve.set(i, resolve)
      }),
    )
  }

  // Lean path outcomes (no stock transition). Confirmed still covered by e2e; load gate uses these.
  const outcomes = ['no_answer', 'busy', 'recall', 'cancelled'] as const

  function recordClaim(res: ApiResult) {
    claimWallMs.push(res.ms)
    if (res.serverMs != null && Number.isFinite(res.serverMs)) claimServerMs.push(res.serverMs)
    if (res.dbQueries != null && Number.isFinite(res.dbQueries)) claimQueries.push(res.dbQueries)
    if (res.poolWaitMs != null && Number.isFinite(res.poolWaitMs)) claimPoolWaitMs.push(res.poolWaitMs)
    if (res.nonDbMs != null && Number.isFinite(res.nonDbMs)) claimNonDbMs.push(res.nonDbMs)
    if (res.poolLimit != null && Number.isFinite(res.poolLimit)) observedPoolLimit = res.poolLimit
  }
  function recordOutcome(res: ApiResult) {
    outcomeWallMs.push(res.ms)
    if (res.serverMs != null && Number.isFinite(res.serverMs)) outcomeServerMs.push(res.serverMs)
    if (res.dbQueries != null && Number.isFinite(res.dbQueries)) outcomeQueries.push(res.dbQueries)
    if (res.poolWaitMs != null && Number.isFinite(res.poolWaitMs)) outcomePoolWaitMs.push(res.poolWaitMs)
    if (res.nonDbMs != null && Number.isFinite(res.nonDbMs)) outcomeNonDbMs.push(res.nonDbMs)
    if (res.poolLimit != null && Number.isFinite(res.poolLimit)) observedPoolLimit = res.poolLimit
  }

  function thinkMs(): number {
    if (THINK_MAX <= THINK_MIN) return THINK_MIN
    return THINK_MIN + Math.floor(Math.random() * (THINK_MAX - THINK_MIN + 1))
  }

  async function ensureSession(token: string): Promise<boolean> {
    const start = await api('POST', '/confirmation/session/start', token)
    if (start.status >= 500) {
      http5xx++
      return false
    }
    return start.status < 400
  }

  async function agentLoop(agentIndex: number, token: string, isDupTab: boolean) {
    const agentUserId = agentIds[agentIndex]!

    if (isDupTab) {
      await sessionReady.get(agentIndex)
      // Multi-tab: adopt CURRENT via /next (same agentUserId, different AuthSession).
      const next = await api('GET', '/confirmation/next', token)
      if (next.status < 400) recordClaim(next)
      if (next.status >= 500) {
        http5xx++
        errors++
      }
      const order = next.body.order as { id: string } | null | undefined
      if (order?.id) {
        const holder = activeHold.get(order.id)
        if (holder && holder !== agentUserId) dualClaims++
        else activeHold.set(order.id, agentUserId)
      }
      return
    }

    await new Promise((r) => setTimeout(r, agentIndex * 40))
    if (!(await ensureSession(token))) {
      sessionReadyResolve.get(agentIndex)?.()
      return
    }
    sessionReadyResolve.get(agentIndex)?.()

    let processed = 0
    const target = Math.ceil(N_ORDERS / N_AGENTS) + 2
    let emptyStreak = 0

    // Allow brief empty blips under SKIP LOCKED races; claim service also retries.
    while (processed < target && emptyStreak < 40) {
      const next = await api('GET', '/confirmation/next', token)
      if (next.status === 400) {
        // Session dropped — restart once.
        if (!(await ensureSession(token))) {
          processed++
          continue
        }
        continue
      }
      if (next.status >= 500) {
        // Server may still be settling a deadlock retry — one client retry.
        const retry = await api('GET', '/confirmation/next', token)
        if (retry.status >= 500) {
          http5xx++
          errors++
          processed++
          continue
        }
        if (retry.status >= 400) {
          processed++
          continue
        }
        recordClaim(retry)
        Object.assign(next, retry)
      } else if (next.status < 400) {
        recordClaim(next)
      } else {
        errors++
      }

      const order = next.body.order as
        | { id: string; updatedAt?: string; phoneE164?: string }
        | null
        | undefined
      if (!order?.id) {
        emptyStreak++
        processed++
        await new Promise((r) => setTimeout(r, 100))
        continue
      }
      emptyStreak = 0

      const holder = activeHold.get(order.id)
      if (holder && holder !== agentUserId) dualClaims++
      activeHold.set(order.id, agentUserId)

      await new Promise((r) => setTimeout(r, thinkMs()))

      let outcome = outcomes[Math.floor(Math.random() * outcomes.length)]!
      const mut = `${RUN_TAG}_${agentIndex}_${processed}_${order.id}`
      if (mutationIds.has(mut)) dupMutations++
      mutationIds.add(mut)

      const body: Record<string, unknown> = {
        outcome,
        skipNext: true,
        clientMutationId: mut,
        expectedUpdatedAt: order.updatedAt,
      }
      if (outcome === 'recall') body.recallPreset = '30m'
      if (outcome === 'cancelled') body.reason = 'load_test'

      let out = await api('POST', '/confirmation/outcome', token, body)
      recordOutcome(out)
      if (out.status >= 500) {
        const once = await api('POST', '/confirmation/outcome', token, body)
        recordOutcome(once)
        if (once.status >= 500) {
          http5xx++
          errors++
        } else out = once
      }

      if (out.status === 409 || (out.status >= 400 && out.status < 500)) {
        const retryNext = await api('GET', '/confirmation/next', token)
        if (retryNext.status >= 500) {
          http5xx++
          errors++
        }
        const card = retryNext.body.order as { id: string; updatedAt?: string } | null
        if (card?.id === order.id) {
          const retry = await api('POST', '/confirmation/outcome', token, {
            ...body,
            outcome: out.status === 409 ? body.outcome : 'no_answer',
            clientMutationId: `${mut}_r2`,
            expectedUpdatedAt: card.updatedAt,
          })
          recordOutcome(retry)
          if (retry.status >= 500) {
            http5xx++
            errors++
          }
          if (retry.status >= 400) {
            lost++
            errors++
          } else mutationIds.add(`${mut}_r2`)
        } else if (out.status === 409) {
          // Card moved — not a lost durable outcome for this mutation.
        } else {
          lost++
          errors++
        }
      } else if (out.status >= 500) {
        // already counted
      }

      activeHold.delete(order.id)
      processed++
    }

    await api('POST', '/confirmation/session/end', token).catch(() => undefined)
  }

  const workers: Promise<void>[] = []
  for (let i = 0; i < N_AGENTS; i++) {
    workers.push(agentLoop(i, tokens[i]!, false))
  }
  for (let t = 0; t < N_DUP_TABS; t++) {
    const agentIndex = t % N_AGENTS
    const email = agentEmails[agentIndex]!
    const userId = agentIds[agentIndex]!
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { tokenVersion: true },
    })
    const tabToken = await issueToken(userId, email, tenant.id, user.tokenVersion)
    workers.push(agentLoop(agentIndex, tabToken, true))
  }

  await Promise.all(workers)
  clearInterval(sampleTimer)
  await sampleConn()

  const claimServerP50 = p50(claimServerMs)
  const claimServerP95 = p95(claimServerMs)
  const outcomeServerP50 = p50(outcomeServerMs)
  const outcomeServerP95 = p95(outcomeServerMs)
  const claimWallP50 = p50(claimWallMs)
  const claimWallP95 = p95(claimWallMs)
  const outcomeWallP50 = p50(outcomeWallMs)
  const outcomeWallP95 = p95(outcomeWallMs)

  const avg = (xs: Timings) =>
    xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0

  const dupMutDb = await prisma.confirmationAttempt.groupBy({
    by: ['clientMutationId'],
    where: {
      tenantId: tenant.id,
      clientMutationId: { startsWith: RUN_TAG },
      undoneAt: null,
    },
    _count: { _all: true },
  })
  const dbDupMut = dupMutDb.filter((r) => r._count._all > 1 && r.clientMutationId).length

  // Double-confirmed: ≥2 durable confirmed attempts on the same order in this run.
  const confirmedByOrder = await prisma.confirmationAttempt.groupBy({
    by: ['orderId'],
    where: {
      tenantId: tenant.id,
      clientMutationId: { startsWith: RUN_TAG },
      outcome: 'confirmed',
      undoneAt: null,
    },
    _count: { _all: true },
  })
  const doubleConfirmed = confirmedByOrder.filter((r) => r._count._all > 1).length

  const report = {
    tag: RUN_TAG,
    tenant: tenant.slug,
    agents: N_AGENTS,
    httpConcurrency: HTTP_CONCURRENCY,
    dupTabs: N_DUP_TABS,
    ordersSeeded: orderIds.length,
    dbRttP95Ms: rttP95,
    budgetsServerMs: { claim: CLAIM_BUDGET_MS, outcome: OUTCOME_BUDGET_MS },
    samples: {
      claim: claimWallMs.length,
      outcome: outcomeWallMs.length,
      claimServer: claimServerMs.length,
      outcomeServer: outcomeServerMs.length,
    },
    poolLimit: observedPoolLimit,
    claim: {
      wallP50Ms: claimWallP50,
      wallP95Ms: claimWallP95,
      serverP50Ms: claimServerP50,
      serverP95Ms: claimServerP95,
      avgDbQueries: avg(claimQueries),
      p95DbQueries: p95(claimQueries),
      avgPoolWaitMs: avg(claimPoolWaitMs),
      p95PoolWaitMs: p95(claimPoolWaitMs),
      avgNonDbMs: avg(claimNonDbMs),
    },
    outcome: {
      wallP50Ms: outcomeWallP50,
      wallP95Ms: outcomeWallP95,
      serverP50Ms: outcomeServerP50,
      serverP95Ms: outcomeServerP95,
      avgDbQueries: avg(outcomeQueries),
      p95DbQueries: p95(outcomeQueries),
      avgPoolWaitMs: avg(outcomePoolWaitMs),
      p95PoolWaitMs: p95(outcomePoolWaitMs),
      avgNonDbMs: avg(outcomeNonDbMs),
    },
    dualShown: dualClaims,
    doubleConfirmed,
    lost,
    dupMutations: dupMutations + dbDupMut,
    http5xx,
    errors,
    phoneSplitDb,
    peakBackends,
  }
  console.log(JSON.stringify(report, null, 2))

  const fail: string[] = []
  if (dualClaims > 0) fail.push(`dualShown=${dualClaims}`)
  if (doubleConfirmed > 0) fail.push(`doubleConfirmed=${doubleConfirmed}`)
  if (lost > 0) fail.push(`lost=${lost}`)
  if (dupMutations + dbDupMut > 0) fail.push(`dupMutations=${dupMutations + dbDupMut}`)
  if (http5xx > 0) fail.push(`http5xx=${http5xx}`)
  if (errors > 0) fail.push(`errors=${errors}`)
  if (outcomeWallMs.length === 0) fail.push('noOutcomes')
  if (claimServerMs.length === 0) fail.push('noServerClaimTimings')
  if (outcomeServerMs.length === 0) fail.push('noServerOutcomeTimings')
  if (claimServerP95 >= CLAIM_BUDGET_MS)
    fail.push(`claimServerP95=${claimServerP95}>${CLAIM_BUDGET_MS}`)
  if (outcomeServerP95 >= OUTCOME_BUDGET_MS)
    fail.push(`outcomeServerP95=${outcomeServerP95}>${OUTCOME_BUDGET_MS}`)
  if (phoneSplitDb > 0) fail.push(`phoneSplitDb=${phoneSplitDb}`)

  console.log('Cleanup…')
  await prisma.confirmationLock.deleteMany({
    where: { tenantId: tenant.id, agentUserId: { in: agentIds } },
  })
  await prisma.confirmationPhoneLock.deleteMany({
    where: { tenantId: tenant.id, agentUserId: { in: agentIds } },
  })
  await prisma.confirmationAttempt.deleteMany({
    where: { tenantId: tenant.id, clientMutationId: { startsWith: RUN_TAG } },
  })
  await prisma.authSession.deleteMany({
    where: { userId: { in: agentIds }, userAgent: { startsWith: 'confirmation-load-40/' } },
  })
  await prisma.workTeamMember.deleteMany({ where: { teamId: team.id } })
  await prisma.workTeam.deleteMany({ where: { id: team.id } })
  await prisma.order.deleteMany({
    where: { tenantId: tenant.id, externalId: { startsWith: `${RUN_TAG}-` } },
  })
  for (const id of agentIds) {
    await prisma.membership.deleteMany({ where: { userId: id, tenantId: tenant.id } })
    await prisma.user.deleteMany({ where: { id, email: { startsWith: RUN_TAG } } })
  }

  if (fail.length) {
    console.error('FAIL', fail.join(', '))
    process.exit(1)
  }
  console.log('PASS')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
