/**
 * Lecture seule du compte Shipper connecté. Aucun POST / PATCH / DELETE.
 * Usage : npm run shipper:smoke
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env'), override: true })

import { PrismaClient } from '@prisma/client'

import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { ShipperClient, type ShipperFetch } from '../src/fulfillment/shipper/shipper-client'
import { resolveShipperAddress, type ShipperDivision } from '../src/fulfillment/shipper/shipper-divisions'
import { mapShipperStatus } from '../src/fulfillment/shipper/shipper-status'

const prisma = new PrismaClient()

const readOnlyFetch: ShipperFetch = async (input) => {
  if (input.method !== 'GET') {
    throw new Error(`Smoke test en lecture seule : ${input.method} ${input.url} refusé`)
  }
  const response = await fetch(input.url, { method: 'GET', headers: input.headers })
  const text = await response.text()
  let body: unknown = text
  if (text) {
    try {
      body = JSON.parse(text) as unknown
    } catch {
      body = text
    }
  }
  const headers: Record<string, string> = {}
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value
  })
  return { status: response.status, body, headers }
}

function pagesOf(body: unknown): { rows: Array<Record<string, unknown>>; last: number } {
  if (Array.isArray(body)) {
    return { rows: body as Array<Record<string, unknown>>, last: 1 }
  }
  const obj = (body ?? {}) as {
    data?: Array<Record<string, unknown>>
    pagination?: { last_page?: number }
  }
  return { rows: obj.data ?? [], last: Math.max(1, Number(obj.pagination?.last_page ?? 1)) }
}

function divisionsOf(body: unknown): ShipperDivision[] {
  if (Array.isArray(body)) return body as ShipperDivision[]
  const obj = (body ?? {}) as { divisions?: ShipperDivision[]; data?: ShipperDivision[] }
  return obj.divisions ?? obj.data ?? []
}

function bump(map: Map<string, number>, key: string) {
  const label = key.trim() || '(vide)'
  map.set(label, (map.get(label) ?? 0) + 1)
}

function formatCounts(map: Map<string, number>): string {
  if (!map.size) return '  (aucun)'
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => `  ${count.toString().padStart(5)}  ${key}`)
    .join('\n')
}

function redactOrder(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body
  const copy = JSON.parse(JSON.stringify(body)) as Record<string, unknown>
  const address = copy.address
  if (address && typeof address === 'object') {
    const row = address as Record<string, unknown>
    for (const key of ['name', 'phone1', 'phone2', 'address1', 'address2']) {
      if (row[key]) row[key] = '[redacted]'
    }
  }
  return copy
}

async function getAll(client: ShipperClient, path: string, label: string) {
  const first = await client.request('GET', `${path}${path.includes('?') ? '&' : '?'}page=1&per_page=100`)
  if (first.status >= 400) {
    throw new Error(`${label} HTTP ${first.status} ${JSON.stringify(first.body).slice(0, 240)}`)
  }
  const parsed = pagesOf(first.body)
  const rows = [...parsed.rows]
  const last = Math.min(parsed.last, 40)
  for (let page = 2; page <= last; page += 1) {
    const next = await client.request('GET', `${path}${path.includes('?') ? '&' : '?'}page=${page}&per_page=100`)
    if (next.status >= 400) break
    rows.push(...pagesOf(next.body).rows)
  }
  return rows
}

async function main() {
  const lines: string[] = []
  const say = (line = '') => {
    lines.push(line)
    console.log(line)
  }

  const account = await prisma.fulfillmentAccount.findFirst({
    where: { provider: 'shipper', status: 'CONNECTED' },
    select: { id: true, tenantId: true, orgName: true, credentialsEnc: true, warehouseId: true },
  })
  if (!account) {
    say('Aucun compte Shipper CONNECTED. Connectez la clé dans Apps avant ce smoke test.')
    process.exitCode = 1
    return
  }

  const crypto = new CredentialsCryptoService({
    get: (key: string) => process.env[key],
  } as never)
  const apiKey = crypto.decryptUtf8(account.credentialsEnc)
  const client = new ShipperClient(apiKey, readOnlyFetch)

  say(`# Shipper smoke (lecture seule)`)
  say(`Compte ${account.id} tenant ${account.tenantId}${account.orgName ? ` · ${account.orgName}` : ''}`)
  say(`Généré ${new Date().toISOString()}`)

  say('\n## 1. Pays et divisions')
  const countries = await client.request('GET', '/countries')
  if (countries.status >= 400) throw new Error(`GET /countries HTTP ${countries.status}`)
  const countryList = Array.isArray(countries.body) ? countries.body : []
  const tn = countryList.find((row) => (row as { code?: string }).code === 'TN') as { name?: string } | undefined
  say(`GET /countries ${countries.status} · TN = ${tn?.name ?? 'ABSENT'}`)

  const level1Res = await client.request('GET', '/countries/TN/divisions?level=1')
  if (level1Res.status >= 400) throw new Error(`divisions level 1 HTTP ${level1Res.status}`)
  const level1 = divisionsOf(level1Res.body)
  const level2: ShipperDivision[] = []
  const level3: ShipperDivision[] = []
  for (const gov of level1) {
    const child = await client.request('GET', `/countries/TN/divisions?level=2&parent_id=${gov.id}`)
    if (child.status >= 400) {
      say(`  division level 2 parent ${gov.id} ${gov.name} HTTP ${child.status}`)
      continue
    }
    const rows = divisionsOf(child.body)
    level2.push(...rows)
    if (!rows[0]) continue
    const probe = await client.request('GET', `/countries/TN/divisions?level=3&parent_id=${rows[0].id}`)
    const probed = probe.status < 400 ? divisionsOf(probe.body) : []
    if (!probed.length) continue
    level3.push(...probed)
    for (const delegation of rows.slice(1)) {
      const grand = await client.request('GET', `/countries/TN/divisions?level=3&parent_id=${delegation.id}`)
      if (grand.status >= 400) continue
      level3.push(...divisionsOf(grand.body))
    }
  }
  say(`Gouvernorats ${level1.length} · délégations ${level2.length} · niveau 3 ${level3.length}`)

  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
  const recent = await prisma.order.findMany({
    where: { tenantId: account.tenantId, createdAt: { gte: since } },
    select: { shippingGov: true, shippingCity: true, fulfillmentDivision2: true },
  })
  const level2ByParent = new Map<number, ShipperDivision[]>()
  for (const row of level2) {
    const list = level2ByParent.get(row.parent_id ?? 0) ?? []
    list.push(row)
    level2ByParent.set(row.parent_id ?? 0, list)
  }
  const seen = new Map<string, { count: number; result: ReturnType<typeof resolveShipperAddress> }>()
  for (const order of recent) {
    const key = `${order.shippingGov ?? ''} | ${order.shippingCity ?? ''} | ${order.fulfillmentDivision2 ?? ''}`
    const prev = seen.get(key)
    if (prev) {
      prev.count += 1
      continue
    }
    seen.set(key, {
      count: 1,
      result: resolveShipperAddress({
        governorate: order.shippingGov,
        city: order.shippingCity,
        storedDivision2: order.fulfillmentDivision2,
        level1,
        level2ByParent,
      }),
    })
  }
  const unmatched = [...seen.entries()].filter(([, row]) => row.result.needsDelegation)
  say(`Commandes 90 j : ${recent.length} · couples adresse ${seen.size} · non appariés ${unmatched.length}`)
  if (!unmatched.length) say('Tous les couples gouvernorat/délégation récents ont un match Shipper.')
  for (const [key, row] of unmatched.sort((a, b) => b[1].count - a[1].count)) {
    say(`  ${row.count}× ${key} → division_1=${row.result.division1 ?? '—'} division_2=${row.result.division2 ?? '—'}`)
  }

  say('\n## 2. Produits')
  const products = await getAll(client, '/products', 'products')
  type Item = {
    level: 'variant' | 'product'
    productUuid: string
    variantUuid: string
    sku: string
    name: string
    qty: number
  }
  const items: Item[] = []
  for (const product of products) {
    const variants = Array.isArray(product.variants) ? (product.variants as Array<Record<string, unknown>>) : []
    if (variants.length) {
      for (const variant of variants) {
        items.push({
          level: 'variant',
          productUuid: String(product.uuid ?? ''),
          variantUuid: String(variant.uuid ?? ''),
          sku: String(variant.sku ?? product.sku ?? ''),
          name: `${product.name ?? ''} ${variant.name ?? ''}`.trim(),
          qty: Number(variant.available_qte ?? product.available_qte ?? 0),
        })
      }
    } else {
      items.push({
        level: 'product',
        productUuid: String(product.uuid ?? ''),
        variantUuid: String(product.uuid ?? ''),
        sku: String(product.sku ?? ''),
        name: String(product.name ?? ''),
        qty: Number(product.available_qte ?? 0),
      })
    }
  }
  const mappings = await prisma.fulfillmentProductMapping.findMany({
    where: { accountId: account.id },
    select: {
      externalVariantId: true,
      externalProductId: true,
      externalSku: true,
      variantId: true,
      variant: { select: { sku: true, title: true } },
    },
  })
  const byExternal = new Map(mappings.map((row) => [row.externalVariantId, row]))
  const ourVariants = await prisma.variant.findMany({
    where: { tenantId: account.tenantId, sku: { not: null } },
    select: { id: true, sku: true, title: true },
  })
  const bySku = new Map(
    ourVariants.filter((row) => row.sku).map((row) => [row.sku!.trim().toLowerCase(), row]),
  )
  say(`Produits Shipper ${products.length} · lignes UUID ${items.length} (variant ${items.filter((i) => i.level === 'variant').length}, product ${items.filter((i) => i.level === 'product').length})`)
  say(`Mappings stockés ${mappings.length} · variantes ERP avec SKU ${ourVariants.length}`)
  let linked = 0
  let skuOnly = 0
  for (const item of items) {
    const mapping = byExternal.get(item.variantUuid)
    const skuHit = item.sku ? bySku.get(item.sku.trim().toLowerCase()) : undefined
    const state = mapping?.variantId ? 'mappé' : skuHit ? 'SKU seul' : 'non lié'
    if (mapping?.variantId) linked += 1
    else if (skuHit) skuOnly += 1
    say(
      `  ${state.padEnd(8)} ${item.level.padEnd(7)} sku=${item.sku || '—'} qte=${item.qty} uuid=${item.variantUuid} product=${item.productUuid} erp=${mapping?.variant?.sku || skuHit?.sku || '—'}`,
    )
  }
  say(`Résumé : mappés ${linked} · SKU sans mapping ${skuOnly} · sans lien ${items.length - linked - skuOnly}`)

  say('\n## 3. Statuts commandes (90 jours)')
  const start = since.toISOString().slice(0, 10)
  const remoteOrders = await getAll(client, `/orders?start_date=${start}`, 'orders')
  const orderStatuses = new Map<string, number>()
  const shipmentStatuses = new Map<string, number>()
  const logStatuses = new Map<string, number>()
  const unmapped = new Map<string, number>()
  type Sample = { id: number; kind: 'delivered' | 'returned' }
  let delivered: Sample | null = null
  let returned: Sample | null = null
  for (const order of remoteOrders) {
    const id = Number(order.id)
    const orderStatus = String(order.status ?? '')
    bump(orderStatuses, orderStatus)
    const mappedOrder = mapShipperStatus('order', orderStatus)
    if (mappedOrder.unknown) bump(unmapped, `order:${orderStatus}`)
    if (!delivered && /deliver/i.test(orderStatus) && !/partial/i.test(orderStatus)) delivered = { id, kind: 'delivered' }
    if (!returned && /return/i.test(orderStatus)) returned = { id, kind: 'returned' }
    const shipments = Array.isArray(order.shipments) ? (order.shipments as Array<Record<string, unknown>>) : []
    for (const shipment of shipments) {
      const status = String(shipment.status ?? '')
      bump(shipmentStatuses, status)
      const mappedShipment = mapShipperStatus('shipment', status)
      if (mappedShipment.unknown) bump(unmapped, `shipment:${status}`)
      if (!delivered && /deliver/i.test(status)) delivered = { id, kind: 'delivered' }
      if (!returned && /return/i.test(status)) returned = { id, kind: 'returned' }
      const logs = Array.isArray(shipment.logs) ? (shipment.logs as Array<Record<string, unknown>>) : []
      const tracking = Array.isArray(shipment.tracking_numbers)
        ? (shipment.tracking_numbers as Array<Record<string, unknown>>)
        : []
      for (const track of tracking) {
        const trackLogs = Array.isArray(track.logs) ? (track.logs as Array<Record<string, unknown>>) : []
        logs.push(...trackLogs)
      }
      for (const log of logs) {
        const raw = String(log.status ?? '')
        bump(logStatuses, raw)
        const mappedLog = mapShipperStatus('shipment', raw)
        if (mappedLog.unknown) bump(unmapped, `log:${raw}`)
      }
    }
  }
  say(`Commandes distantes ${remoteOrders.length} depuis ${start}`)
  say('Statuts commande :')
  say(formatCounts(orderStatuses))
  say('Statuts expédition :')
  say(formatCounts(shipmentStatuses))
  say('Statuts des logs de suivi :')
  say(formatCounts(logStatuses))
  say(unmapped.size ? 'Non couverts par le mapping :' : 'Tous les statuts vus sont couverts par le mapping.')
  if (unmapped.size) say(formatCounts(unmapped))

  say('\n## 4. Webhooks')
  const hooks = await client.request('GET', '/webhooks')
  if (hooks.status >= 400) {
    say(`GET /webhooks HTTP ${hooks.status}`)
  } else {
    const list = Array.isArray(hooks.body) ? (hooks.body as Array<Record<string, unknown>>) : pagesOf(hooks.body).rows
    const ours = list.filter((row) => String(row.url ?? '').includes(`/webhooks/fulfillment/shipper/${account.id}`))
    say(`Webhooks distants ${list.length} · les nôtres ${ours.length}`)
    const shown = ours.length ? ours : list
    if (!shown.length) say('  (aucun webhook)')
    for (const row of shown) {
      say(
        `  id=${row.id} status=${row.status ?? '—'} failures=${row.failure_count ?? row.failures ?? 0} url=${row.url ?? '—'}`,
      )
    }
  }

  say('\n## 5. Exemples livré / retourné')
  if (!delivered) say('Aucune livraison dans la fenêtre.')
  if (!returned) say('Aucun retour dans la fenêtre.')
  for (const sample of [delivered, returned]) {
    if (!sample) continue
    const detail = await client.request('GET', `/orders/${sample.id}`)
    say(`\nGET /orders/${sample.id} (${sample.kind}) HTTP ${detail.status}`)
    if (detail.status >= 400) {
      say(JSON.stringify(detail.body).slice(0, 400))
      continue
    }
    const raw = detail.body as Record<string, unknown>
    say('Mapper :')
    say(`  order ${JSON.stringify(raw.status)} → ${JSON.stringify(mapShipperStatus('order', String(raw.status ?? '')))}`)
    const shipments = Array.isArray(raw.shipments) ? (raw.shipments as Array<Record<string, unknown>>) : []
    for (const shipment of shipments) {
      say(
        `  shipment ${JSON.stringify(shipment.status)} → ${JSON.stringify(mapShipperStatus('shipment', String(shipment.status ?? '')))}`,
      )
    }
    say('Brut (coordonnées masquées) :')
    say(JSON.stringify(redactOrder(raw), null, 2).slice(0, 4000))
  }

  say('\nFin. Aucune écriture Shipper.')
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
