#!/usr/bin/env node
// Order-list bulk actions benchmark against the TEST API (5099, local DB, wms-demo only).
// Replays the request sequence the Order list sends for each action and reads the
// server-side [Perf] lines (DEBUG_PERF=1) from the API log.
//
// node scripts/perf/bulk-actions-bench.mjs --log <api log file> --variant <variantId> \
//   --warehouse <warehouseId> [--sizes 1,10,25] [--proxy-control http://127.0.0.1:55433] [--out result.json]
//   [--client before|after]   request pattern of the old or the current Order list (default after)
import { readFileSync, statSync, writeFileSync } from 'node:fs'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
)
const API = args.api ?? 'http://127.0.0.1:5099'
if (new URL(API).port !== '5099') {
  console.error('[bench] refusing: only the test API on 5099 (local DB) is allowed')
  process.exit(1)
}
const LOG = args.log
const VARIANT = args.variant
const WAREHOUSE = args.warehouse
const SIZES = String(args.sizes ?? '1,10').split(',').map(Number)
const PROXY_CONTROL = args['proxy-control'] ?? null
const PROXY_DELAY = Number(args['proxy-delay'] ?? 35)
const CLIENT = args.client === 'before' ? 'before' : 'after'
if (!LOG || !VARIANT || !WAREHOUSE) {
  console.error('[bench] --log, --variant and --warehouse are required')
  process.exit(1)
}

let token = ''
async function call(method, path, body) {
  const t0 = performance.now()
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  const ms = performance.now() - t0
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 200)}`)
  return { ms, data: text ? JSON.parse(text) : null }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function proxyDelay(on) {
  if (PROXY_CONTROL) await fetch(`${PROXY_CONTROL}/delay/${on ? PROXY_DELAY : 0}`)
}

function logOffset() {
  return statSync(LOG).size
}
function perfLinesSince(offset) {
  const text = readFileSync(LOG).subarray(offset).toString('utf8')
  return text
    .split('\n')
    .filter((l) => l.includes('[Perf]'))
    .map((l) => {
      const clean = l.replace(/\x1b\[[\d;]*m/g, '')
      const m = clean.match(/\[Perf\]\s+(\S+) (\S+) (\d+) total=(\d+)ms queries=~?(\d+) db=~?(\d+)ms(?: \| (.*))?/)
      if (!m) return null
      return { route: `${m[1]} ${m[2]}`, status: +m[3], total: +m[4], queries: +m[5], steps: (m[7] ?? '').trim() }
    })
    .filter(Boolean)
}

async function setupOrders(n) {
  const ids = []
  for (let i = 0; i < n; i++) {
    const { data } = await call('POST', '/orders', {
      customerName: `Perf Bench ${i + 1}`,
      customerPhone: `2${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`,
      shippingCity: 'Tunis',
      shippingAddress: '1 rue du test',
      shippingGov: 'Tunis',
      total: 42,
      lines: [{ title: 'Perf', quantity: 1, unitPrice: 35, variantId: VARIANT }],
    })
    const id = data?.internalId ?? data?.id
    const confirmed = await call('PATCH', `/orders/${id}/status`, { status: 'CONFIRMED', source: 'table' })
    if (confirmed.data?.appliedStatus !== 'CONFIRMED') throw new Error(`order ${id} → ${confirmed.data?.appliedStatus}`)
    ids.push(id)
  }
  return ids
}

/** Sum of sequential request times + server traces for one UI action. */
async function sqlStatements() {
  if (!PROXY_CONTROL) return 0
  const res = await fetch(`${PROXY_CONTROL}/stats`)
  return (await res.json()).statements
}

async function measure(label, n, fn) {
  await sleep(300)
  const off = logOffset()
  const s0 = await sqlStatements()
  const t0 = performance.now()
  const note = await fn()
  const wall = performance.now() - t0
  await sleep(500)
  const lines = perfLinesSince(off)
  const queries = (await sqlStatements()) - s0
  const slowest = [...lines].sort((a, b) => b.total - a.total)[0]
  const row = { action: label, orders: n, wallMs: Math.round(wall), requests: lines.length, sqlStatements: queries, note: note ?? '', slowestRequest: slowest ? `${slowest.route} ${slowest.total}ms` : '', slowestSteps: slowest?.steps.split(' ').slice(0, 3).join(' ') ?? '', detail: lines }
  console.log(`${label.padEnd(32)} n=${String(n).padStart(2)} wall=${String(row.wallMs).padStart(6)}ms requests=${String(row.requests).padStart(3)} sql=${String(queries).padStart(5)} ${note ?? ''} | ${row.slowestRequest} | ${row.slowestSteps}`)
  return row
}

const listQuery = '/orders?page=1&pageSize=50&status=CONFIRMED'
async function refetchList() {
  await Promise.all([call('GET', listQuery), call('GET', '/orders/counts')])
}

async function main() {
  await proxyDelay(false)
  const login = await call('POST', '/auth/login', { email: 'owner@wms-demo.test', password: 'WmsDemo!2026Aa', cfTurnstileToken: 'dev' })
  token = login.data.access_token
  await call('PATCH', '/company', { tradeName: 'WMS Demo', phone: '71000000', address: '1 rue de la démo, Tunis' })
  const totalNeeded = SIZES.reduce((s, n) => s + 2 * n, 0)
  await call('POST', '/inventory/adjust', { lines: [{ variantId: VARIANT, qty: totalNeeded + 5 }], reason: 'perf bench fixtures', warehouseId: WAREHOUSE })
  const fixtures = []
  for (const n of SIZES) fixtures.push({ n, prepare: await setupOrders(n), pickup: await setupOrders(n) })
  await proxyDelay(true)
  await sleep(1000)
  await call('GET', '/orders/counts')

  const rows = []
  for (const { n, prepare, pickup } of fixtures) {
    rows.push(
      await measure('Prepare: open dialog', n, async () => {
        await Promise.all([call('GET', '/shipping/settings'), call('GET', '/shipping/accounts'), call('GET', '/inventory/warehouses')])
        await call('POST', '/inventory/orders/prepare-preview', { orderIds: prepare, targetWarehouseId: null })
        await Promise.all([
          call('GET', '/shipping/tariffs/estimates?governorate=Tunis'),
          call('GET', '/shipping/prepare/prerequisites?carrierAccountId=none'),
        ])
      }),
    )
    rows.push(
      await measure('Prepare: submit', n, async () => {
        await call('GET', '/shipping/prepare/prerequisites?carrierAccountId=none')
        const ok = []
        for (let i = 0; i < prepare.length; i += 15) {
          const { data } = await call('POST', '/shipping/prepare', { orderIds: prepare.slice(i, i + 15), carrierAccountId: 'none' })
          ok.push(...data.ok.map((o) => o.orderId))
          if (data.failed.length) console.log('  prepare failures:', data.failed.map((f) => f.reason).join('; '))
        }
        if (ok.length && CLIENT === 'before') {
          await call('POST', '/shipping/print-jobs/labels', { orderIds: ok })
          await call('GET', '/shipping/settings')
          await call('POST', '/shipping/print-jobs/picking', { orderIds: ok, statuses: ['PACKING', 'READY_TO_SHIP', 'CONFIRMED'] })
        } else if (ok.length) {
          await Promise.all([
            call('POST', '/shipping/print-jobs/labels', { orderIds: ok }),
            call('POST', '/shipping/print-jobs/picking', { orderIds: ok, statuses: ['PACKING', 'READY_TO_SHIP', 'CONFIRMED'] }),
          ])
        }
        await refetchList()
      }),
    )
    rows.push(
      await measure('Store pickup (Retrait sur place)', n, async () => {
        if (CLIENT === 'after') {
          const { data } = await call('POST', '/orders/bulk-status', { ids: pickup, status: 'STORE_PICKUP' })
          await refetchList()
          return data.failed ? `FAILED ${data.failed}/${n}: ${String(data.results.find((r) => !r.ok)?.reason ?? '').slice(0, 90)}` : ''
        }
        const results = await Promise.allSettled(
          pickup.map(async (id) => {
            await call('PATCH', `/orders/${id}/status`, { status: 'STORE_PICKUP', source: 'bulk' })
            await refetchList()
          }),
        )
        const failed = results.filter((r) => r.status === 'rejected')
        return failed.length ? `FAILED ${failed.length}/${n}: ${String(failed[0].reason?.message ?? '').slice(0, 90)}` : ''
      }),
    )
    rows.push(
      await measure('Print picking list', n, async () => {
        await call('POST', '/shipping/print-jobs/picking', { orderIds: prepare, statuses: ['PACKING', 'READY_TO_SHIP', 'CONFIRMED'] })
      }),
    )
  }
  if (args.out) writeFileSync(args.out, JSON.stringify(rows, null, 2))
}

main().catch((e) => {
  console.error('[bench]', e.message)
  void proxyDelay(true)
  process.exit(1)
})
