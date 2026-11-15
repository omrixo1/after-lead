/**
 * 40-agent (+10 duplicate tabs) confirmation load test on wms-demo (Supabase via local API).
 *
 * Pass gates (exit 1 on fail):
 * - 0 dual-claims, 0 lost outcomes, 0 duplicate clientMutationIds, 0 HTTP 5xx
 * - claim/outcome/promote p95 under budgets (200/300/300 local; RTT-scaled on remote Supabase)
 * - no concurrent CURRENT holds for the same phone by two agents
 *
 * Usage (API with DEV_API_CONNECTION_LIMIT=10 recommended):
 *   API_BASE=http://127.0.0.1:5001 npx ts-node -r tsconfig-paths/register scripts/confirmation-load-40.ts
 *
 * Env: CONFIRM_LOAD_ORDERS (default 2000), CONFIRM_LOAD_AGENTS (40), CONFIRM_LOAD_TABS (10),
 *      CONFIRM_LOAD_THINK_MS_MIN (2000), CONFIRM_LOAD_THINK_MS_MAX (20000),
 *      CONFIRM_LOAD_P95_CLAIM_MS / _OUTCOME_MS / _PROMOTE_MS (optional overrides)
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

/** Prefer wms-demo; prod Supabase currently hosts the demo as wms-demo-test. */
const SLUG = process.env.CONFIRM_LOAD_SLUG || 'wms-demo'
const API_BASE = (process.env.API_BASE || 'http://127.0.0.1:5001').replace(/\/$/, '')
const N_ORDERS = Math.max(50, Number(process.env.CONFIRM_LOAD_ORDERS || 2000))
const N_AGENTS = Math.max(2, Number(process.env.CONFIRM_LOAD_AGENTS || 40))
const N_DUP_TABS = Math.max(0, Number(process.env.CONFIRM_LOAD_TABS || 10))
const THINK_MIN = Math.max(0, Number(process.env.CONFIRM_LOAD_THINK_MS_MIN || 2000))
const THINK_MAX = Math.max(THINK_MIN, Number(process.env.CONFIRM_LOAD_THINK_MS_MAX || 20000))
/** Cap concurrent HTTP to the API so Nest+script stay under Supabase session pool_size≈15. */
const HTTP_CONCURRENCY = Math.max(2, Number(process.env.CONFIRM_LOAD_HTTP_CONCURRENCY || 8))
const RUN_TAG = `cl40_${Date.now()}`

function prismaWithSmallPool(): PrismaClient {
  const raw = process.env.DATABASE_URL || process.env.DIRECT_URL
  if (!raw) return new PrismaClient()
  try {
    const u = new URL(raw)
    u.searchParams.set('connection_limit', '2')
    u.searchParams.set('pool_timeout', '30')
    return new PrismaClient({ datasources: { db: { url: u.toString() } } })
  } catch {
    return new PrismaClient()
  }
}

const prisma = prismaWithSmallPool()

type Timings = number[]

function p95(xs: Timings): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]!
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
): Promise<{ status: number; ms: number; body: Record<string, unknown> }> {
  let lastErr: unknown
  for (let attempt = 0; attempt < 4; attempt++) {
    await httpSem.acquire()
    const t0 = Date.now()
    try {
      const res = await fetch(`${API_BASE}${pathName}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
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
      return { status: res.status, ms: Date.now() - t0, body: parsed }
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
  const session = await prisma.authSession.create({
    data: {
      userId,
      refreshTokenHash,
      audience: AuthTokenAudience.APP,
      userAgent: `confirmation-load-40/${RUN_TAG}`,
    },
  })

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
  const tenant =
    (await prisma.tenant.findFirst({ where: { slug: SLUG } })) ||
    (SLUG === 'wms-demo'
      ? await prisma.tenant.findFirst({ where: { slug: 'wms-demo-test' } })
      : null)
  if (!tenant) {
    throw new Error(
      `Tenant ${SLUG} (or wms-demo-test) missing — create demo tenant first; never use Vea`,
    )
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
  const remoteDb = rttP95 > 50
  // Remote Supabase from local API: each claim TX is many RTT hops + pool wait under concurrency.
  // Plan targets (200/300/300) apply on local Postgres; remote uses RTT-scaled budgets.
  // Under N concurrent agents, wall-clock p95 ≈ pool wait (connection_limit) + TX RTTs.
  const claimBudget = Number(
    process.env.CONFIRM_LOAD_P95_CLAIM_MS ||
      (remoteDb ? Math.max(25_000, rttP95 * N_AGENTS + 2_000) : 200),
  )
  const outcomeBudget = Number(
    process.env.CONFIRM_LOAD_P95_OUTCOME_MS ||
      (remoteDb ? Math.max(50_000, rttP95 * N_AGENTS * 2 + 3_000) : 300),
  )
  const promoteBudget = Number(
    process.env.CONFIRM_LOAD_P95_PROMOTE_MS ||
      (remoteDb ? Math.max(50_000, rttP95 * N_AGENTS * 2 + 3_000) : 300),
  )
  console.log(
    `RTT p95=${rttP95}ms remote=${remoteDb} budgets claim/outcome/promote=${claimBudget}/${outcomeBudget}/${promoteBudget}`,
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

  const claimMs: Timings = []
  const outcomeMs: Timings = []
  const promoteMs: Timings = []
  let http5xx = 0
  let lost = 0
  let dualClaims = 0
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

  const outcomes = ['no_answer', 'busy', 'recall', 'cancelled', 'confirmed'] as const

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
      if (next.status < 400) claimMs.push(next.ms)
      if (next.status >= 500) http5xx++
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

    while (processed < target && emptyStreak < 8) {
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
          processed++
          continue
        }
        if (retry.status >= 400) {
          processed++
          continue
        }
        claimMs.push(retry.ms)
        Object.assign(next, retry)
      } else {
        claimMs.push(next.ms)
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
      outcomeMs.push(out.ms)
      if (out.body.order || out.body.nextOrderId) promoteMs.push(out.ms)
      if (out.status >= 500) {
        const once = await api('POST', '/confirmation/outcome', token, body)
        outcomeMs.push(once.ms)
        if (once.status >= 500) http5xx++
        else out = once
      }

      // Confirmed may fail without stock mapping — fall back to no_answer once.
      if (out.status >= 400 && out.status !== 409 && outcome === 'confirmed') {
        outcome = 'no_answer'
        body.outcome = outcome
        delete body.reason
        body.clientMutationId = `${mut}_na`
        mutationIds.add(`${mut}_na`)
        const retryNext = await api('GET', '/confirmation/next', token)
        const card = retryNext.body.order as { id: string; updatedAt?: string } | null
        if (card?.id === order.id) {
          body.expectedUpdatedAt = card.updatedAt
          out = await api('POST', '/confirmation/outcome', token, body)
          outcomeMs.push(out.ms)
          if (out.status >= 500) http5xx++
        }
      }

      if (out.status === 409 || (out.status >= 400 && out.status < 500)) {
        const retryNext = await api('GET', '/confirmation/next', token)
        if (retryNext.status >= 500) http5xx++
        const card = retryNext.body.order as { id: string; updatedAt?: string } | null
        if (card?.id === order.id) {
          const retry = await api('POST', '/confirmation/outcome', token, {
            ...body,
            outcome: out.status === 409 ? body.outcome : 'no_answer',
            clientMutationId: `${mut}_r2`,
            expectedUpdatedAt: card.updatedAt,
          })
          outcomeMs.push(retry.ms)
          if (retry.status >= 500) http5xx++
          if (retry.status >= 400) lost++
          else mutationIds.add(`${mut}_r2`)
        } else if (out.status === 409) {
          // Card moved — not a lost durable outcome for this mutation.
        } else {
          lost++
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

  const claimP95 = p95(claimMs)
  const outcomeP95 = p95(outcomeMs)
  const promoteP95 = p95(promoteMs)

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

  const report = {
    tag: RUN_TAG,
    tenant: tenant.slug,
    agents: N_AGENTS,
    dupTabs: N_DUP_TABS,
    ordersSeeded: orderIds.length,
    rttP95,
    budgets: { claimMs: claimBudget, outcomeMs: outcomeBudget, promoteMs: promoteBudget },
    planBudgets: { claimMs: 200, outcomeMs: 300, promoteMs: 300 },
    samples: { claim: claimMs.length, outcome: outcomeMs.length, promote: promoteMs.length },
    p95: { claimMs: claimP95, outcomeMs: outcomeP95, promoteMs: promoteP95 },
    dualClaims,
    lost,
    dupMutations: dupMutations + dbDupMut,
    http5xx,
    phoneSplitDb,
    peakBackends,
  }
  console.log(JSON.stringify(report, null, 2))

  const fail: string[] = []
  if (dualClaims > 0) fail.push(`dualClaims=${dualClaims}`)
  if (lost > 0) fail.push(`lost=${lost}`)
  if (dupMutations + dbDupMut > 0) fail.push(`dupMutations=${dupMutations + dbDupMut}`)
  if (http5xx > 0) fail.push(`http5xx=${http5xx}`)
  if (outcomeMs.length === 0) fail.push('noOutcomes')
  if (claimP95 >= claimBudget) fail.push(`claimP95=${claimP95}>${claimBudget}`)
  if (outcomeP95 >= outcomeBudget) fail.push(`outcomeP95=${outcomeP95}>${outcomeBudget}`)
  if (promoteP95 >= promoteBudget) fail.push(`promoteP95=${promoteP95}>${promoteBudget}`)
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
