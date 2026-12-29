#!/usr/bin/env node
/**
 * Reset one tenant's stock and ready bags to 0.
 *
 *   node scripts/reset-tenant-stock.mjs --tenant dolera
 *   node scripts/reset-tenant-stock.mjs --tenant dolera --apply
 *   STOCK_RESET_SERVER_PUSH=1 node scripts/reset-tenant-stock.mjs --tenant dolera --push-shopify
 *
 * Default is a dry run (read-only). --apply writes. Shopify push is server-only.
 * This first version only accepts tenant slug dolera.
 */
import { createDecipheriv, createHash, randomBytes } from 'crypto'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { config as loadDotenv } from 'dotenv'
import pg from 'pg'

const __dirname = dirname(fileURLToPath(import.meta.url))
loadDotenv({ path: resolve(__dirname, '../.env') })

const ALLOWED_SLUG = 'dolera'
const IMPORT_CANCELLED_TAG = 'import_cancelled'
const HISTORY_REASON = 'Stock réinitialisé'
const PREPACK_LOCATION = 'COLIS-PRETS'
const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION?.trim() || '2026-10'
const ENC_PREFIX = 'enc:gcm1:'

function argValue(flag) {
  const i = process.argv.indexOf(flag)
  if (i < 0) return null
  return process.argv[i + 1] ?? null
}

function hasFlag(flag) {
  return process.argv.includes(flag)
}

function abort(message) {
  console.error(`ABORT: ${message}`)
  process.exit(1)
}

function dbUrl() {
  const url = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim()
  if (!url) abort('DIRECT_URL / DATABASE_URL missing')
  return url
}

function hostOf(url) {
  try {
    const u = new URL(url)
    return `${u.hostname}:${u.port || '5432'}`
  } catch {
    return '(unparsed)'
  }
}

function stampDate(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}${m}${day}`
}

function backupName(table, date) {
  return `backup_${table}_${date}`
}

function newId(prefix) {
  return `${prefix}_${randomBytes(12).toString('hex')}`
}

function isAfterLeadTracking(tracking) {
  const t = tracking?.trim()
  return Boolean(t) && /^AL/i.test(t)
}

/** Real Intigo NID: non-empty, not an After Lead AL… number. */
function hasIntigoNid(tracking) {
  const t = tracking?.trim() ?? ''
  return Boolean(t) && !isAfterLeadTracking(t)
}

function variantLabel(row) {
  const product = row.product?.trim() || ''
  const title = row.title?.trim() || ''
  const sku = row.sku?.trim() || ''
  const name = [product, title && title !== 'Default Title' ? title : null].filter(Boolean).join(' — ')
  return sku ? `${name} [${sku}]` : name || row.id
}

async function connect() {
  const url = dbUrl()
  console.log(`db ${hostOf(url)}`)
  const client = new pg.Client({
    connectionString: url,
    ssl: url.includes('supabase') || url.includes('pooler.supabase') ? { rejectUnauthorized: false } : undefined,
  })
  await client.connect()
  return client
}

async function loadTenant(client, slug) {
  if (!slug) abort('pass --tenant <slug>')
  if (slug !== ALLOWED_SLUG) abort(`tenant slug must be ${ALLOWED_SLUG} (got ${slug})`)
  const { rows } = await client.query(`SELECT id, slug, name FROM "Tenant" WHERE slug = $1`, [slug])
  if (!rows[0]) abort(`tenant ${slug} not found`)
  if (rows[0].slug !== ALLOWED_SLUG) abort(`resolved slug ${rows[0].slug} is not ${ALLOWED_SLUG}`)
  return rows[0]
}

async function snapshot(client, tenantId) {
  const settings = (
    await client.query(
      `SELECT "reservationMode", "stockSourceMode", "wmsEnabled" FROM "TenantInventorySettings" WHERE "tenantId" = $1`,
      [tenantId],
    )
  ).rows[0] ?? { reservationMode: 'SHELF', stockSourceMode: 'AFTER_LEAD', wmsEnabled: false }

  const variants = (
    await client.query(
      `
      SELECT v.id, v.sku, v.title, v."isBundle", v."isQuantityOffer", p.title AS product
      FROM "Variant" v
      JOIN "Product" p ON p.id = v."productId"
      WHERE v."tenantId" = $1
      ORDER BY p.title, v.title, v.sku
      `,
      [tenantId],
    )
  ).rows

  const levels = (
    await client.query(
      `
      SELECT il.id, il."variantId", il."warehouseId", il."locationId",
             il."onHand", il.reserved, il.damaged, il."qualityControl", il."safetyStock", il.incoming,
             loc.code AS "locationCode", loc."heldByUserId"
      FROM "InventoryLevel" il
      JOIN "Warehouse" w ON w.id = il."warehouseId"
      JOIN "WarehouseLocation" loc ON loc.id = il."locationId"
      WHERE w."tenantId" = $1
      `,
      [tenantId],
    )
  ).rows

  const bagUnits = (
    await client.query(
      `
      SELECT l."variantId",
             SUM(s."qtyParcels" * l.qty)::int AS "inBags",
             SUM(s."qtyReserved" * l.qty)::int AS "reservedBags"
      FROM "WmsPrepackStock" s
      JOIN "WmsPackTemplateLine" l ON l."templateId" = s."templateId"
      WHERE s."tenantId" = $1
      GROUP BY l."variantId"
      `,
      [tenantId],
    )
  ).rows

  const bags = (
    await client.query(
      `
      SELECT s.id, t.code, t.name, s."qtyParcels", s."qtyReserved", s."labelsToRemove"
      FROM "WmsPrepackStock" s
      JOIN "WmsPackTemplate" t ON t.id = s."templateId"
      WHERE s."tenantId" = $1
      ORDER BY t.code
      `,
      [tenantId],
    )
  ).rows

  const reservedOrders = (
    await client.query(
      `
      SELECT o.id, o."externalNumber", o.status, o.carrier, o."trackingNumber",
             COUNT(a.id)::int AS bags
      FROM "WmsPrepackAllocation" a
      JOIN "Order" o ON o.id = a."orderId"
      WHERE a."tenantId" = $1
        AND a.status = 'RESERVED'
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY[$2]::text[])
      GROUP BY o.id, o."externalNumber", o.status, o.carrier, o."trackingNumber"
      ORDER BY o."externalNumber"
      `,
      [tenantId, IMPORT_CANCELLED_TAG],
    )
  ).rows

  const looseReservedOrders = (
    await client.query(
      `
      SELECT o.id, o."externalNumber", o.status, o.carrier, o."trackingNumber"
      FROM "Order" o
      WHERE o."tenantId" = $1
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY[$2]::text[])
        AND EXISTS (
          SELECT 1 FROM "InventoryMovement" m
          WHERE m."orderId" = o.id
            AND m.type IN ('RESERVE', 'RELEASE')
          GROUP BY m."orderId"
          HAVING (
            SUM(CASE WHEN m.type = 'RESERVE' THEN m.qty ELSE 0 END)
            - SUM(CASE WHEN m.type = 'RELEASE' THEN m.qty ELSE 0 END)
          ) > 0
        )
      ORDER BY o."externalNumber"
      `,
      [tenantId, IMPORT_CANCELLED_TAG],
    )
  ).rows

  const nidOrders = (
    await client.query(
      `
      SELECT o.id, o."externalNumber", o.status, o.carrier, o."trackingNumber"
      FROM "Order" o
      WHERE o."tenantId" = $1
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY[$2]::text[])
        AND o."trackingNumber" IS NOT NULL
        AND BTRIM(o."trackingNumber") <> ''
        AND o."trackingNumber" NOT ILIKE 'AL%'
      ORDER BY o."externalNumber"
      `,
      [tenantId, IMPORT_CANCELLED_TAG],
    )
  ).rows

  const counts = (
    await client.query(
      `
      SELECT
        (SELECT COUNT(*)::int FROM "StockLayer" WHERE "tenantId" = $1) AS layers,
        (SELECT COALESCE(SUM("qtyRemaining"),0)::int FROM "StockLayer" WHERE "tenantId" = $1) AS "layerQty",
        (SELECT COUNT(*)::int FROM "WmsHandout" WHERE "tenantId" = $1) AS handouts,
        (SELECT COUNT(*)::int FROM "WmsHandoutLine" l JOIN "WmsHandout" h ON h.id = l."handoutId" WHERE h."tenantId" = $1) AS "handoutLines",
        (SELECT COUNT(*)::int FROM "WmsHandoutLinePlan" p
           JOIN "WmsHandoutLine" l ON l.id = p."lineId"
           JOIN "WmsHandout" h ON h.id = l."handoutId"
           WHERE h."tenantId" = $1) AS "handoutPlans",
        (SELECT COUNT(*)::int FROM "WmsPrepackBatch" WHERE "tenantId" = $1) AS "prepackBatches",
        (SELECT COUNT(*)::int FROM "InventoryMovement" WHERE "tenantId" = $1) AS movements,
        (SELECT COUNT(*)::int FROM "CycleCount" WHERE "tenantId" = $1) AS counts,
        (SELECT COUNT(*)::int FROM "CycleCountLine" cl JOIN "CycleCount" c ON c.id = cl."countId" WHERE c."tenantId" = $1) AS "countLines",
        (SELECT COUNT(*)::int FROM "WmsPrepackAllocation" WHERE "tenantId" = $1 AND status = 'RESERVED') AS "allocReserved",
        (SELECT COUNT(*)::int FROM "WmsPrepackAllocation" WHERE "tenantId" = $1 AND status = 'USED') AS "allocUsed",
        (SELECT COUNT(*)::int FROM "PickTask" WHERE "tenantId" = $1 AND status::text <> 'CANCELLED') AS "pickTasks",
        (SELECT COALESCE(SUM("qtyParcels"),0)::int FROM "WmsPrepackStock" WHERE "tenantId" = $1) AS "bagParcels"
      `,
      [tenantId],
    )
  ).rows[0]

  const kits = (
    await client.query(
      `
      SELECT b.id, b.title, p.title AS product, bc."componentVariantId", bc.qty
      FROM "BundleComponent" bc
      JOIN "Variant" b ON b.id = bc."bundleVariantId"
      JOIN "Product" p ON p.id = b."productId"
      WHERE b."tenantId" = $1 AND b."isBundle" = true
      `,
      [tenantId],
    )
  ).rows

  const mappings = (
    await client.query(
      `
      SELECT m.id, m."variantId", m."inventoryItemId", m."unitsPerItem",
             c.id AS "connectionId", c.provider, c.name, c.status, c."externalAccountId", c.settings
      FROM "ProductMapping" m
      JOIN "AppConnection" c ON c.id = m."connectionId"
      WHERE c."tenantId" = $1 AND m.active = true AND m."variantId" IS NOT NULL
      `,
      [tenantId],
    )
  ).rows

  const stage = (
    await client.query(
      `
      SELECT id, name FROM "OrderStage"
      WHERE "tenantId" = $1 AND "globalStatus" = 'AWAITING_PARCEL' AND hidden = false AND "isDefault" = true
      LIMIT 1
      `,
      [tenantId],
    )
  ).rows[0] ?? (
    await client.query(
      `
      SELECT id, name FROM "OrderStage"
      WHERE "tenantId" = $1 AND "globalStatus" = 'AWAITING_PARCEL' AND hidden = true
      LIMIT 1
      `,
      [tenantId],
    )
  ).rows[0]

  return {
    settings,
    variants,
    levels,
    bagUnits,
    bags,
    reservedOrders,
    looseReservedOrders,
    nidOrders,
    counts,
    kits,
    mappings,
    stage,
  }
}

function positionsOf(snap) {
  const bagByVariant = new Map(snap.bagUnits.map((r) => [r.variantId, r]))
  const byVariant = new Map()
  for (const v of snap.variants) {
    byVariant.set(v.id, {
      variant: v,
      onHand: 0,
      reservedLoose: 0,
      inBags: 0,
      reservedBags: bagByVariant.get(v.id)?.reservedBags ?? 0,
      withPacker: 0,
      damaged: 0,
    })
  }
  for (const level of snap.levels) {
    const row = byVariant.get(level.variantId)
    if (!row) continue
    if (level.heldByUserId) {
      row.withPacker += level.onHand
      continue
    }
    row.onHand += level.onHand
    row.reservedLoose += level.reserved
    row.damaged += level.damaged
    if (level.locationCode === PREPACK_LOCATION) row.inBags += level.onHand
  }
  for (const row of byVariant.values()) {
    if (!row.inBags) row.inBags = bagByVariant.get(row.variant.id)?.inBags ?? 0
    row.reserved = row.reservedLoose + row.reservedBags
  }
  return [...byVariant.values()]
}

function kitsPossible(snap, positions) {
  const available = new Map()
  for (const p of positions) {
    const avail = Math.max(0, p.onHand - p.reserved - p.damaged)
    available.set(p.variant.id, avail)
  }
  const byKit = new Map()
  for (const row of snap.kits) {
    if (!byKit.has(row.id)) byKit.set(row.id, { id: row.id, label: `${row.product} — ${row.title}`, parts: [] })
    byKit.get(row.id).parts.push(row)
  }
  return [...byKit.values()].map((kit) => {
    let possible = Infinity
    for (const part of kit.parts) {
      const have = available.get(part.componentVariantId) ?? 0
      possible = Math.min(possible, Math.floor(have / Math.max(1, part.qty)))
    }
    if (!Number.isFinite(possible)) possible = 0
    return { ...kit, possible }
  })
}

function backupTables(date) {
  return [
    'InventoryLevel',
    'StockLayer',
    'WmsPrepackStock',
    'WmsPrepackAllocation',
    'WmsPrepackBatch',
    'WmsHandout',
    'WmsHandoutLine',
    'WmsHandoutLinePlan',
    'InventoryMovement',
    'CycleCount',
    'CycleCountLine',
    'PickTask',
    'PickTaskLine',
    'Order',
    'OrderStatusHistory',
  ].map((table) => backupName(table, date))
}

function printDryRun(tenant, snap, date) {
  const positions = positionsOf(snap)
  const kits = kitsPossible(snap, positions)
  const nidIds = new Set(snap.nidOrders.map((o) => o.id))
  const reservedMove = snap.reservedOrders.filter((o) => !nidIds.has(o.id) && !hasIntigoNid(o.trackingNumber))
  const reservedSkip = snap.reservedOrders.filter((o) => nidIds.has(o.id) || hasIntigoNid(o.trackingNumber))

  console.log('')
  console.log(`Tenant ${tenant.name} (${tenant.slug})  mode=${snap.settings.reservationMode}  source=${snap.settings.stockSourceMode}`)
  console.log(`Dry run — no writes. Backup tables on apply:`)
  for (const name of backupTables(date)) console.log(`  ${name}`)

  console.log('')
  console.log('Per variant  physique / réservé / en colis prêts   before → after')
  for (const p of positions) {
    if (p.variant.isBundle && !p.variant.isQuantityOffer) continue
    console.log(
      `  ${variantLabel(p.variant)}`,
    )
    console.log(
      `    physique ${p.onHand} → 0    réservé ${p.reserved} → 0    en colis prêts ${p.inBags} → 0    damaged ${p.damaged} → 0    chez préparateur ${p.withPacker} → 0`,
    )
  }

  console.log('')
  console.log('Kits possibles')
  if (!kits.length) console.log('  (none)')
  for (const kit of kits) console.log(`  ${kit.label}: ${kit.possible} → 0`)

  console.log('')
  console.log(`Ready bags: ${snap.counts.bagParcels} parcels across ${snap.bags.length} template stock row(s) → 0 (templates kept)`)
  for (const b of snap.bags) {
    console.log(`  ${b.code} ${b.name}: parcels ${b.qtyParcels} → 0, reserved ${b.qtyReserved} → 0`)
  }

  console.log('')
  console.log('Deletes')
  console.log(`  handouts ${snap.counts.handouts} (lines ${snap.counts.handoutLines}, plans ${snap.counts.handoutPlans})`)
  console.log(`  prepack batches ${snap.counts.prepackBatches}`)
  console.log(`  stock layers ${snap.counts.layers} (qtyRemaining ${snap.counts.layerQty} → 0, rows deleted)`)
  console.log(`  movements ${snap.counts.movements}`)
  console.log(`  counts ${snap.counts.counts} (lines ${snap.counts.countLines})`)
  console.log(`  reserved bag allocations ${snap.counts.allocReserved} → RELEASED`)
  console.log(`  used bag allocations ${snap.counts.allocUsed}`)
  console.log(`  pick tasks still open/done ${snap.counts.pickTasks} → CANCELLED if any`)

  console.log('')
  console.log(`Orders holding reservations: ${snap.reservedOrders.length} order(s), ${snap.counts.allocReserved} bag(s)`)
  for (const o of snap.reservedOrders) {
    const nid = hasIntigoNid(o.trackingNumber) ? 'yes' : 'no'
    const action = nid === 'yes' ? 'SKIP (Intigo NID)' : `release + Attente colis, history « ${HISTORY_REASON} »`
    console.log(`  ${o.externalNumber ?? o.id}  ${o.status}  bags=${o.bags}  NID ${nid}  ${action}`)
  }
  if (snap.looseReservedOrders.length) {
    console.log(`Loose reservations still on ledger: ${snap.looseReservedOrders.length}`)
    for (const o of snap.looseReservedOrders) {
      const nid = hasIntigoNid(o.trackingNumber) ? 'yes' : 'no'
      console.log(`  ${o.externalNumber ?? o.id}  ${o.status}  NID ${nid}`)
    }
  }

  console.log('')
  console.log(`Orders with an Intigo NID (not touched): ${snap.nidOrders.length}`)
  if (!snap.nidOrders.length) console.log('  (none)')
  for (const o of snap.nidOrders) {
    console.log(`  ${o.externalNumber ?? o.id}  ${o.status}  carrier=${o.carrier ?? '—'}  NID yes`)
  }
  if (reservedSkip.length) {
    console.log(`Reserved orders skipped because of NID: ${reservedSkip.length}`)
  }

  const shops = new Map()
  for (const m of snap.mappings) {
    if (!shops.has(m.connectionId)) {
      const push = m.settings?.stockPush ?? {}
      shops.set(m.connectionId, {
        name: m.name,
        provider: m.provider,
        status: m.status,
        pushEnabled: push.enabled === true,
        locations: push.locationMappings ? Object.keys(push.locationMappings).length : 0,
        mapped: 0,
      })
    }
    shops.get(m.connectionId).mapped += 1
  }
  console.log('')
  console.log('Shopify stock push (after apply, server only — not from this Mac)')
  if (!shops.size) console.log('  no mapped channel variants')
  for (const s of shops.values()) {
    console.log(
      `  ${s.provider} ${s.name}  status=${s.status}  mapped=${s.mapped}  pushEnabled=${s.pushEnabled}  locationMappings=${s.locations}`,
    )
  }
  console.log(`  reserved orders to move: ${reservedMove.length}`)
  return { reservedMove, reservedSkip, positions, kits }
}

async function tableExists(client, name) {
  const { rows } = await client.query(`SELECT to_regclass($1) AS reg`, [`public."${name}"`])
  return Boolean(rows[0]?.reg)
}

async function backup(client, tenantId, date, orderIds) {
  const names = backupTables(date)
  for (const name of names) {
    if (await tableExists(client, name)) abort(`backup table ${name} already exists`)
  }

  const q = (sql, params) => client.query(sql, params)

  await q(
    `CREATE TABLE "${backupName('InventoryLevel', date)}" AS
     SELECT il.* FROM "InventoryLevel" il
     JOIN "Warehouse" w ON w.id = il."warehouseId"
     WHERE w."tenantId" = $1`,
    [tenantId],
  )
  await q(`CREATE TABLE "${backupName('StockLayer', date)}" AS SELECT * FROM "StockLayer" WHERE "tenantId" = $1`, [tenantId])
  await q(`CREATE TABLE "${backupName('WmsPrepackStock', date)}" AS SELECT * FROM "WmsPrepackStock" WHERE "tenantId" = $1`, [tenantId])
  await q(
    `CREATE TABLE "${backupName('WmsPrepackAllocation', date)}" AS SELECT * FROM "WmsPrepackAllocation" WHERE "tenantId" = $1`,
    [tenantId],
  )
  await q(`CREATE TABLE "${backupName('WmsPrepackBatch', date)}" AS SELECT * FROM "WmsPrepackBatch" WHERE "tenantId" = $1`, [tenantId])
  await q(`CREATE TABLE "${backupName('WmsHandout', date)}" AS SELECT * FROM "WmsHandout" WHERE "tenantId" = $1`, [tenantId])
  await q(
    `CREATE TABLE "${backupName('WmsHandoutLine', date)}" AS
     SELECT l.* FROM "WmsHandoutLine" l JOIN "WmsHandout" h ON h.id = l."handoutId" WHERE h."tenantId" = $1`,
    [tenantId],
  )
  await q(
    `CREATE TABLE "${backupName('WmsHandoutLinePlan', date)}" AS
     SELECT p.* FROM "WmsHandoutLinePlan" p
     JOIN "WmsHandoutLine" l ON l.id = p."lineId"
     JOIN "WmsHandout" h ON h.id = l."handoutId"
     WHERE h."tenantId" = $1`,
    [tenantId],
  )
  await q(
    `CREATE TABLE "${backupName('InventoryMovement', date)}" AS SELECT * FROM "InventoryMovement" WHERE "tenantId" = $1`,
    [tenantId],
  )
  await q(`CREATE TABLE "${backupName('CycleCount', date)}" AS SELECT * FROM "CycleCount" WHERE "tenantId" = $1`, [tenantId])
  await q(
    `CREATE TABLE "${backupName('CycleCountLine', date)}" AS
     SELECT cl.* FROM "CycleCountLine" cl JOIN "CycleCount" c ON c.id = cl."countId" WHERE c."tenantId" = $1`,
    [tenantId],
  )
  await q(`CREATE TABLE "${backupName('PickTask', date)}" AS SELECT * FROM "PickTask" WHERE "tenantId" = $1`, [tenantId])
  await q(
    `CREATE TABLE "${backupName('PickTaskLine', date)}" AS
     SELECT pl.* FROM "PickTaskLine" pl JOIN "PickTask" t ON t.id = pl."taskId" WHERE t."tenantId" = $1`,
    [tenantId],
  )
  if (orderIds.length) {
    await q(`CREATE TABLE "${backupName('Order', date)}" AS SELECT * FROM "Order" WHERE id = ANY($1::text[])`, [orderIds])
    await q(
      `CREATE TABLE "${backupName('OrderStatusHistory', date)}" AS SELECT * FROM "OrderStatusHistory" WHERE "orderId" = ANY($1::text[])`,
      [orderIds],
    )
  } else {
    await q(`CREATE TABLE "${backupName('Order', date)}" AS SELECT * FROM "Order" WHERE false`)
    await q(`CREATE TABLE "${backupName('OrderStatusHistory', date)}" AS SELECT * FROM "OrderStatusHistory" WHERE false`)
  }
  console.log('Backup tables created:')
  for (const name of names) console.log(`  ${name}`)
}

async function applyReset(client, tenant, snap, reservedMove) {
  const tenantId = tenant.id
  const orderIds = reservedMove.map((o) => o.id)
  const stageId = snap.stage?.id ?? null

  await client.query('BEGIN')
  try {
    if (orderIds.length) {
      await client.query(
        `
        UPDATE "WmsPrepackAllocation"
        SET status = 'RELEASED', "releasedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "tenantId" = $1 AND "orderId" = ANY($2::text[]) AND status = 'RESERVED'
        `,
        [tenantId, orderIds],
      )
    }
    await client.query(
      `
      UPDATE "WmsPrepackAllocation"
      SET status = 'RELEASED', "releasedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "tenantId" = $1 AND status IN ('RESERVED', 'USED')
      `,
      [tenantId],
    )
    await client.query(
      `
      UPDATE "WmsPrepackStock"
      SET "qtyParcels" = 0, "qtyReserved" = 0, "labelsToRemove" = 0, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "tenantId" = $1
      `,
      [tenantId],
    )
    await client.query(
      `
      UPDATE "InventoryLevel" il
      SET "onHand" = 0, reserved = 0, damaged = 0, "qualityControl" = 0, "safetyStock" = 0, incoming = 0,
          "updatedAt" = CURRENT_TIMESTAMP
      FROM "Warehouse" w
      WHERE w.id = il."warehouseId" AND w."tenantId" = $1
      `,
      [tenantId],
    )
    await client.query(`DELETE FROM "StockLayer" WHERE "tenantId" = $1`, [tenantId])
    await client.query(
      `
      UPDATE "PickTask"
      SET status = 'CANCELLED', "updatedAt" = CURRENT_TIMESTAMP
      WHERE "tenantId" = $1 AND status::text <> 'CANCELLED'
      `,
      [tenantId],
    )
    await client.query(`DELETE FROM "InventoryMovement" WHERE "tenantId" = $1`, [tenantId])
    await client.query(
      `DELETE FROM "CycleCountLine" WHERE "countId" IN (SELECT id FROM "CycleCount" WHERE "tenantId" = $1)`,
      [tenantId],
    )
    await client.query(`DELETE FROM "CycleCount" WHERE "tenantId" = $1`, [tenantId])
    await client.query(`DELETE FROM "WmsPrepackBatch" WHERE "tenantId" = $1`, [tenantId])
    await client.query(
      `DELETE FROM "WmsHandoutLinePlan" WHERE "lineId" IN (
         SELECT l.id FROM "WmsHandoutLine" l JOIN "WmsHandout" h ON h.id = l."handoutId" WHERE h."tenantId" = $1
       )`,
      [tenantId],
    )
    await client.query(
      `DELETE FROM "WmsHandoutLine" WHERE "handoutId" IN (SELECT id FROM "WmsHandout" WHERE "tenantId" = $1)`,
      [tenantId],
    )
    await client.query(`DELETE FROM "WmsHandout" WHERE "tenantId" = $1`, [tenantId])

    for (const order of reservedMove) {
      await client.query(
        `
        UPDATE "Order"
        SET status = 'AWAITING_PARCEL',
            "stageId" = COALESCE($3, "stageId"),
            "parcelWaitJson" = '[]'::jsonb,
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = $1 AND "tenantId" = $2
        `,
        [order.id, tenantId, stageId],
      )
      await client.query(
        `UPDATE "OrderStatusHistory" SET "exitedAt" = CURRENT_TIMESTAMP WHERE "orderId" = $1 AND "exitedAt" IS NULL`,
        [order.id],
      )
      await client.query(
        `
        INSERT INTO "OrderStatusHistory"
          (id, "orderId", "fromStatus", "toStatus", "actorUserId", reason, "reasonCode", "reasonParams", "enteredAt", "createdAt")
        VALUES ($1, $2, $3, 'AWAITING_PARCEL', NULL, $4, NULL, $5::jsonb, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `,
        [
          newId('osh'),
          order.id,
          order.status,
          HISTORY_REASON,
          JSON.stringify({ changeSource: 'system', rule: 'stockReset' }),
        ],
      )
    }

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  }
}

async function invariant(client, tenantId) {
  const drifts = (
    await client.query(
      `
      SELECT il."variantId", il."locationId", il."onHand",
             COALESCE(SUM(sl."qtyRemaining"), 0)::int AS "layerSum"
      FROM "InventoryLevel" il
      JOIN "Warehouse" wh ON wh.id = il."warehouseId"
      LEFT JOIN "StockLayer" sl
        ON sl."variantId" = il."variantId" AND sl."locationId" = il."locationId"
      WHERE wh."tenantId" = $1
      GROUP BY il."variantId", il."locationId", il."onHand"
      HAVING il."onHand" <> COALESCE(SUM(sl."qtyRemaining"), 0)
      `,
      [tenantId],
    )
  ).rows

  const leftover = (
    await client.query(
      `
      SELECT
        (SELECT COALESCE(SUM(il."onHand"),0)::int FROM "InventoryLevel" il JOIN "Warehouse" w ON w.id = il."warehouseId" WHERE w."tenantId" = $1) AS "onHand",
        (SELECT COALESCE(SUM(il.reserved),0)::int FROM "InventoryLevel" il JOIN "Warehouse" w ON w.id = il."warehouseId" WHERE w."tenantId" = $1) AS reserved,
        (SELECT COALESCE(SUM(il.damaged),0)::int FROM "InventoryLevel" il JOIN "Warehouse" w ON w.id = il."warehouseId" WHERE w."tenantId" = $1) AS damaged,
        (SELECT COALESCE(SUM("qtyParcels"),0)::int FROM "WmsPrepackStock" WHERE "tenantId" = $1) AS bags,
        (SELECT COALESCE(SUM("qtyReserved"),0)::int FROM "WmsPrepackStock" WHERE "tenantId" = $1) AS "bagsReserved",
        (SELECT COUNT(*)::int FROM "WmsPrepackAllocation" WHERE "tenantId" = $1 AND status = 'RESERVED') AS "allocReserved",
        (SELECT COUNT(*)::int FROM "WmsHandout" WHERE "tenantId" = $1) AS handouts,
        (SELECT COUNT(*)::int FROM "InventoryMovement" WHERE "tenantId" = $1) AS movements
      `,
      [tenantId],
    )
  ).rows[0]

  const bagUnits = (
    await client.query(
      `
      SELECT COALESCE(SUM(s."qtyParcels" * l.qty),0)::int AS units
      FROM "WmsPrepackStock" s
      JOIN "WmsPackTemplateLine" l ON l."templateId" = s."templateId"
      WHERE s."tenantId" = $1
      `,
      [tenantId],
    )
  ).rows[0].units

  const prepackOnHand = (
    await client.query(
      `
      SELECT COALESCE(SUM(il."onHand"),0)::int AS units
      FROM "InventoryLevel" il
      JOIN "Warehouse" w ON w.id = il."warehouseId"
      JOIN "WarehouseLocation" loc ON loc.id = il."locationId"
      WHERE w."tenantId" = $1 AND loc.code = $2
      `,
      [tenantId, PREPACK_LOCATION],
    )
  ).rows[0].units

  const confirmedNoBag = (
    await client.query(
      `
      SELECT COUNT(*)::int AS n
      FROM "Order" o
      WHERE o."tenantId" = $1
        AND o.status::text IN ('CONFIRMED', 'PACKING', 'READY_TO_SHIP')
        AND NOT EXISTS (
          SELECT 1 FROM "WmsPrepackAllocation" a
          WHERE a."orderId" = o.id AND a.status::text IN ('RESERVED', 'USED')
        )
      `,
      [tenantId],
    )
  ).rows[0].n

  const issues = []
  if (drifts.length) issues.push(`layer drift ${drifts.length}`)
  if (leftover.onHand !== 0) issues.push(`onHand ${leftover.onHand}`)
  if (leftover.reserved !== 0) issues.push(`reserved ${leftover.reserved}`)
  if (leftover.damaged !== 0) issues.push(`damaged ${leftover.damaged}`)
  if (leftover.bags !== 0) issues.push(`bags ${leftover.bags}`)
  if (leftover.bagsReserved !== 0) issues.push(`bagsReserved ${leftover.bagsReserved}`)
  if (leftover.allocReserved !== 0) issues.push(`allocReserved ${leftover.allocReserved}`)
  if (bagUnits !== prepackOnHand) issues.push(`bagUnits ${bagUnits} vs COLIS-PRETS ${prepackOnHand}`)
  if (confirmedNoBag !== 0) issues.push(`CONFIRMED/PACKING/READY_TO_SHIP without bag: ${confirmedNoBag}`)

  console.log('')
  console.log('Invariant')
  console.log(`  layer drift rows: ${drifts.length}`)
  console.log(`  onHand=${leftover.onHand} reserved=${leftover.reserved} damaged=${leftover.damaged}`)
  console.log(`  bags=${leftover.bags} bagsReserved=${leftover.bagsReserved} reservedAlloc=${leftover.allocReserved}`)
  console.log(`  COLIS-PRETS units=${prepackOnHand} bagUnits=${bagUnits}`)
  console.log(`  confirmed without bag=${confirmedNoBag}`)
  console.log(`  handouts=${leftover.handouts} movements=${leftover.movements}`)
  if (issues.length) {
    console.log(`  FAIL ${issues.join('; ')}`)
    return false
  }
  console.log('  OK 0 drift')
  return true
}

function decryptJson(stored) {
  const secret = process.env.APP_CREDENTIALS_ENCRYPTION_KEY?.trim()
  if (!secret) abort('APP_CREDENTIALS_ENCRYPTION_KEY missing')
  if (!stored?.startsWith(ENC_PREFIX)) abort('Shopify credentials are not in the expected encrypted form')
  const key = createHash('sha256').update(secret, 'utf8').digest()
  const parts = stored.slice(ENC_PREFIX.length).split(':')
  if (parts.length !== 3) abort('Shopify credentials ciphertext is invalid')
  const [ivB64, tagB64, dataB64] = parts
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  const plain = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8')
  return JSON.parse(plain)
}

function gid(kind, id) {
  const s = String(id)
  return s.startsWith('gid://') ? s : `gid://shopify/${kind}/${s}`
}

async function shopifyGraphql(shop, accessToken, query, variables) {
  const url = `https://${shop.replace(/\/$/, '')}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
    body: JSON.stringify({ query, variables }),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}`)
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join('; '))
  return json.data
}

async function pushShopifyZero(client, tenantId) {
  if (process.platform === 'darwin') abort('Shopify stock push must run on the server, not from this Mac')
  if (process.env.STOCK_RESET_SERVER_PUSH !== '1') abort('set STOCK_RESET_SERVER_PUSH=1 on the server to push Shopify stock')

  const connections = (
    await client.query(
      `SELECT id, provider, name, status, "credentialsEnc", settings FROM "AppConnection" WHERE "tenantId" = $1 AND provider = 'shopify'`,
      [tenantId],
    )
  ).rows

  let pushed = 0
  let errors = 0
  for (const connection of connections) {
    if (connection.status !== 'CONNECTED') {
      console.log(`skip ${connection.name}: status ${connection.status}`)
      continue
    }
    const creds = decryptJson(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) {
      console.log(`skip ${connection.name}: incomplete Shopify credentials`)
      errors += 1
      continue
    }
    const mappings = (
      await client.query(
        `SELECT "inventoryItemId" FROM "ProductMapping" WHERE "connectionId" = $1 AND active = true AND "variantId" IS NOT NULL AND "inventoryItemId" IS NOT NULL`,
        [connection.id],
      )
    ).rows
    const push = connection.settings?.stockPush ?? {}
    let locationIds = Object.keys(push.locationMappings ?? {})
    if (!locationIds.length) {
      const data = await shopifyGraphql(
        creds.shop,
        creds.accessToken,
        `query { locations(first: 20) { nodes { id isActive } } }`,
        {},
      )
      locationIds = (data.locations?.nodes ?? []).filter((n) => n.isActive).map((n) => n.id)
    }
    console.log(`Shopify ${connection.name}: ${mappings.length} mapped item(s), ${locationIds.length} location(s)`)
    for (const mapping of mappings) {
      for (const locationId of locationIds) {
        try {
          const data = await shopifyGraphql(
            creds.shop,
            creds.accessToken,
            `mutation InventorySetQuantities($input: InventorySetQuantitiesInput!) {
               inventorySetQuantities(input: $input) {
                 inventoryAdjustmentGroup { id }
                 userErrors { field message }
               }
             }`,
            {
              input: {
                name: 'available',
                reason: 'correction',
                referenceDocumentUri: 'afterlead://stock-reset',
                inventories: [
                  {
                    inventoryItemId: gid('InventoryItem', mapping.inventoryItemId),
                    locationId: gid('Location', locationId),
                    quantity: 0,
                  },
                ],
              },
            },
          )
          const userErrors = data.inventorySetQuantities?.userErrors ?? []
          if (userErrors.length) throw new Error(userErrors.map((e) => e.message).join('; '))
          pushed += 1
        } catch (err) {
          errors += 1
          console.log(`  push failed item=${mapping.inventoryItemId}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
    }
  }
  console.log(`Shopify push done: pushed=${pushed} errors=${errors}`)
  if (errors) process.exitCode = 1
}

async function main() {
  const slug = argValue('--tenant')
  const apply = hasFlag('--apply')
  const pushShopify = hasFlag('--push-shopify')
  if (apply && pushShopify) abort('run --apply first, then --push-shopify on the server')
  if (pushShopify && process.platform === 'darwin') abort('Shopify stock push must run on the server, not from this Mac')

  const date = stampDate()
  const client = await connect()
  try {
    const tenant = await loadTenant(client, slug)
    const snap = await snapshot(client, tenant.id)
    const printed = printDryRun(tenant, snap, date)

    if (pushShopify) {
      await pushShopifyZero(client, tenant.id)
      return
    }

    const driftNow = (
      await client.query(
        `
        SELECT COUNT(*)::int AS n FROM (
          SELECT il."variantId", il."locationId"
          FROM "InventoryLevel" il
          JOIN "Warehouse" wh ON wh.id = il."warehouseId"
          LEFT JOIN "StockLayer" sl
            ON sl."variantId" = il."variantId" AND sl."locationId" = il."locationId"
          WHERE wh."tenantId" = $1
          GROUP BY il."variantId", il."locationId", il."onHand"
          HAVING il."onHand" <> COALESCE(SUM(sl."qtyRemaining"), 0)
        ) d
        `,
        [tenant.id],
      )
    ).rows[0].n
    console.log('')
    console.log(`Current layer drift: ${driftNow}`)

    if (!apply) {
      console.log('')
      console.log('Dry run complete. Re-run with --apply only after explicit OK.')
      return
    }

    if (printed.reservedSkip.length) {
      abort('reserved orders with an Intigo NID are present — refusing to apply')
    }

    console.log('')
    console.log('APPLY')
    await backup(
      client,
      tenant.id,
      date,
      printed.reservedMove.map((o) => o.id),
    )
    await applyReset(client, tenant, snap, printed.reservedMove)
    const after = await snapshot(client, tenant.id)
    printDryRun(tenant, after, date)
    const ok = await invariant(client, tenant.id)
    console.log('')
    console.log('Apply complete. Shopify push 0 must run on the server:')
    console.log(`  STOCK_RESET_SERVER_PUSH=1 node scripts/reset-tenant-stock.mjs --tenant ${ALLOWED_SLUG} --push-shopify`)
    if (!ok) process.exitCode = 1
  } finally {
    await client.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
