#!/usr/bin/env node
// Single-endpoint timings for the COD flow on the TEST API (5099, local DB, wms-demo only).
// Creates 2 confirmed orders, then calls each endpoint in flow order and reads the
// server-side [Perf] line (DEBUG_PERF=1) + SQL statements counted by latency-proxy.mjs.
//
// node scripts/perf/endpoints-bench.mjs --log <api log> --variant <variantId> --warehouse <warehouseId> \
//   [--warehouse2 <other warehouse for the change>] [--proxy-control http://127.0.0.1:55433] [--proxy-delay 35] [--out result.json]
import { readFileSync, statSync, writeFileSync } from 'node:fs'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
)
const API = args.api ?? 'http://127.0.0.1:5099'
if (new URL(API).port !== '5099') {
  console.error('[bench] refusing: only the test API on 5099 (local DB) is allowed')
  process.exit(1)
}
const { log: LOG, variant: VARIANT, warehouse: WAREHOUSE } = args
const WAREHOUSE2 = args.warehouse2 ?? WAREHOUSE
const PROXY_CONTROL = args['proxy-control'] ?? null
const PROXY_DELAY = Number(args['proxy-delay'] ?? 35)
if (!LOG || !VARIANT || !WAREHOUSE) {
  console.error('[bench] --log, --variant and --warehouse are required')
  process.exit(1)
}

let token = ''
async function call(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  return { status: res.status, data: text ? safeJson(text) : null }
}
function safeJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}
async function must(method, path, body) {
  const r = await call(method, path, body)
  if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`)
  return r
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function proxyDelay(on) {
  if (PROXY_CONTROL) await fetch(`${PROXY_CONTROL}/delay/${on ? PROXY_DELAY : 0}`)
}
async function sqlStatements() {
  if (!PROXY_CONTROL) return 0
  return (await (await fetch(`${PROXY_CONTROL}/stats`)).json()).statements
}
function perfLinesSince(offset) {
  return readFileSync(LOG)
    .subarray(offset)
    .toString('utf8')
    .split('\n')
    .map((l) => l.replace(/\x1b\[[\d;]*m/g, ''))
    .map((l) => l.match(/\[Perf\]\s+(\S+) (\S+) (\d+) total=(\d+)ms queries=~?(\d+) db=~?(\d+)ms(?: \| (.*))?/))
    .filter(Boolean)
    .map((m) => ({ route: `${m[1]} ${m[2]}`, status: +m[3], total: +m[4], queries: +m[5], steps: (m[7] ?? '').trim() }))
}

const rows = []
async function measure(label, method, path, body) {
  await sleep(300)
  const off = statSync(LOG).size
  const s0 = await sqlStatements()
  const t0 = performance.now()
  const res = await call(method, path, body)
  const wall = Math.round(performance.now() - t0)
  await sleep(400)
  const line = perfLinesSince(off).find((l) => l.route.startsWith(method)) ?? null
  const sql = (await sqlStatements()) - s0
  const row = {
    endpoint: label,
    status: res.status,
    wallMs: wall,
    prismaQueries: line?.queries ?? null,
    sqlStatements: sql,
    steps: line?.steps.split(' ').slice(0, 4).join(' ') ?? '',
    error: res.status >= 400 ? JSON.stringify(res.data).slice(0, 160) : '',
  }
  rows.push(row)
  console.log(
    `${label.padEnd(44)} ${row.status} wall=${String(wall).padStart(5)}ms prisma=${String(row.prismaQueries ?? '?').padStart(3)} sql=${String(sql).padStart(4)} | ${row.steps}${row.error ? ` | ${row.error}` : ''}`,
  )
  return res
}

async function confirmedOrder(label) {
  const { data } = await must('POST', '/orders', {
    customerName: `Perf ${label}`,
    customerPhone: `2${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`,
    shippingCity: 'Tunis',
    shippingAddress: '1 rue du test',
    shippingGov: 'Tunis',
    total: 42,
    lines: [{ title: 'Perf', quantity: 1, unitPrice: 35, variantId: VARIANT }],
  })
  const id = data?.internalId ?? data?.id
  await must('PATCH', `/orders/${id}/status`, { status: 'CONFIRMED', source: 'table' })
  return id
}

async function main() {
  await proxyDelay(false)
  const login = await must('POST', '/auth/login', { email: 'owner@wms-demo.test', password: 'WmsDemo!2026Aa', cfTurnstileToken: 'dev' })
  token = login.data.access_token
  await must('PATCH', '/company', { tradeName: 'WMS Demo', phone: '71000000', address: '1 rue de la démo, Tunis' })
  await must('POST', '/inventory/adjust', { lines: [{ variantId: VARIANT, qty: 5 }], reason: 'perf bench fixtures', warehouseId: WAREHOUSE })
  const a = await confirmedOrder('A')
  const b = await confirmedOrder('B')
  await proxyDelay(true)
  await sleep(800)
  await call('GET', '/orders/counts')

  await measure('GET /orders/:id', 'GET', `/orders/${a}`)
  await measure('POST /inventory/orders/prepare-preview', 'POST', '/inventory/orders/prepare-preview', { orderIds: [a], targetWarehouseId: null })
  await measure('GET /shipping/prepare/prerequisites', 'GET', '/shipping/prepare/prerequisites?carrierAccountId=none')
  await measure('POST /inventory/orders/:id/warehouse', 'POST', `/inventory/orders/${b}/warehouse`, { warehouseId: WAREHOUSE2 })
  await measure('POST /shipping/prepare (1 order)', 'POST', '/shipping/prepare', { orderIds: [a], carrierAccountId: 'none' })
  await measure('POST /inventory/wms/pack/:id/start', 'POST', `/inventory/wms/pack/${a}/start`)
  // Double-fired effect: two starts at once on a fresh order.
  const c = await confirmedOrder('C')
  await proxyDelay(false)
  await must('POST', '/shipping/prepare', { orderIds: [c], carrierAccountId: 'none' })
  await proxyDelay(true)
  const twice = await Promise.all([
    call('POST', `/inventory/wms/pack/${c}/start`),
    call('POST', `/inventory/wms/pack/${c}/start`),
  ])
  const statuses = twice.map((r) => r.status)
  rows.push({ endpoint: 'pack start ×2 concurrent', statuses })
  console.log(`pack start ×2 concurrent → ${statuses.join(', ')}${twice.some((r) => r.status >= 400) ? ` | ${JSON.stringify(twice.find((r) => r.status >= 400).data).slice(0, 160)}` : ''}`)
  await proxyDelay(false)
  if (args.out) writeFileSync(args.out, JSON.stringify(rows, null, 2))
}

main().catch(async (e) => {
  console.error('[bench]', e.message)
  await proxyDelay(false).catch(() => undefined)
  process.exit(1)
})
