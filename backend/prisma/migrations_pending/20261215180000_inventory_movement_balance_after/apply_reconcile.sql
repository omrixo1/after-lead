-- Apply ONLY after reviewing report_reconcile.sql on DIRECT_URL.
-- For each (tenant, variant, warehouse) where final balanceAfter ≠ in-scope onHand,
-- insert an opening ADJUST seed (reasonCode = BALANCE_AFTER_OPENING_OFFSET) so the last
-- balanceAfter equals today's available stock. Idempotent via reasonCode marker.
-- These rows are business-invisible (excluded from Mouvements / aggregates via
-- excludeOpeningOffsetMovementsWhere) — they only seed the balanceAfter chain.

-- 1) Diffs
CREATE TEMP TABLE _bal_reconcile_diff ON COMMIT DROP AS
WITH last_bal AS (
  SELECT DISTINCT ON (m."tenantId", m."variantId", m."warehouseId")
    m."tenantId",
    m."variantId",
    m."warehouseId",
    m."balanceAfter" AS computed,
    m."createdAt" AS last_at
  FROM "InventoryMovement" m
  WHERE m."balanceAfter" IS NOT NULL
  ORDER BY m."tenantId", m."variantId", m."warehouseId",
           m."createdAt" DESC, m.id DESC
),
actual AS (
  SELECT
    w."tenantId",
    il."variantId",
    il."warehouseId",
    SUM(il."onHand")::int AS actual
  FROM "InventoryLevel" il
  JOIN "Warehouse" w ON w.id = il."warehouseId"
  JOIN "WarehouseLocation" wl ON wl.id = il."locationId"
  WHERE w."archivedAt" IS NULL
    AND wl."heldByUserId" IS NULL
    AND wl.code NOT IN ('COLIS-PRETS', 'STAGING-OUT')
  GROUP BY w."tenantId", il."variantId", il."warehouseId"
),
joined AS (
  SELECT
    COALESCE(l."tenantId", a."tenantId") AS "tenantId",
    COALESCE(l."variantId", a."variantId") AS "variantId",
    COALESCE(l."warehouseId", a."warehouseId") AS "warehouseId",
    COALESCE(l.computed, 0) AS computed,
    COALESCE(a.actual, 0) AS actual,
    COALESCE(a.actual, 0) - COALESCE(l.computed, 0) AS offset,
    l.last_at
  FROM last_bal l
  FULL OUTER JOIN actual a
    ON a."tenantId" = l."tenantId"
   AND a."variantId" = l."variantId"
   AND a."warehouseId" = l."warehouseId"
)
SELECT * FROM joined WHERE offset <> 0;

-- Skip partitions that already have an opening-offset seed
DELETE FROM _bal_reconcile_diff d
WHERE EXISTS (
  SELECT 1 FROM "InventoryMovement" m
  WHERE m."tenantId" = d."tenantId"
    AND m."variantId" = d."variantId"
    AND m."warehouseId" = d."warehouseId"
    AND m."reasonCode" = 'BALANCE_AFTER_OPENING_OFFSET'
);

-- 2) Insert opening seeds (createdAt = 1 ms before earliest movement, or now if none)
INSERT INTO "InventoryMovement" (
  "id",
  "tenantId",
  "variantId",
  "warehouseId",
  "type",
  "qty",
  "reason",
  "reasonCode",
  "createdAt",
  "balanceAfter"
)
SELECT
  'imov_bal_off_' || md5(d."tenantId" || d."variantId" || d."warehouseId"),
  d."tenantId",
  d."variantId",
  d."warehouseId",
  'ADJUST'::"InventoryMovementType",
  d.offset,
  'balanceAfter opening offset (migration reconcile)',
  'BALANCE_AFTER_OPENING_OFFSET',
  COALESCE(
    (
      SELECT MIN(m."createdAt") - interval '1 millisecond'
      FROM "InventoryMovement" m
      WHERE m."tenantId" = d."tenantId"
        AND m."variantId" = d."variantId"
        AND m."warehouseId" = d."warehouseId"
        AND m."reasonCode" IS DISTINCT FROM 'BALANCE_AFTER_OPENING_OFFSET'
    ),
    CURRENT_TIMESTAMP
  ),
  -- provisional; recomputed below for the partition
  d.offset
FROM _bal_reconcile_diff d
ON CONFLICT ("id") DO NOTHING;

-- 3) Recompute balanceAfter for affected partitions (same scope rules as migration.sql)
WITH affected AS (
  SELECT DISTINCT "tenantId", "variantId", "warehouseId" FROM _bal_reconcile_diff
),
ordered AS (
  SELECT
    m.id,
    m."tenantId",
    m."variantId",
    m."warehouseId",
    m."createdAt",
    m.qty,
    m.type::text AS type,
    lf."heldByUserId" AS from_held,
    lf.code AS from_code,
    lt."heldByUserId" AS to_held,
    lt.code AS to_code,
    (m."locationFromId" IS NOT NULL OR m."locationToId" IS NOT NULL) AS has_locs
  FROM "InventoryMovement" m
  JOIN affected a
    ON a."tenantId" = m."tenantId"
   AND a."variantId" = m."variantId"
   AND a."warehouseId" = m."warehouseId"
  LEFT JOIN "WarehouseLocation" lf ON lf.id = m."locationFromId"
  LEFT JOIN "WarehouseLocation" lt ON lt.id = m."locationToId"
),
scoped AS (
  SELECT
    o.*,
    CASE
      WHEN o.type IN ('RESERVE', 'RELEASE') THEN 0
      WHEN o.has_locs THEN
        (CASE
          WHEN o.to_code IS NOT NULL
            AND o.to_held IS NULL
            AND o.to_code NOT IN ('COLIS-PRETS', 'STAGING-OUT')
          THEN ABS(o.qty) ELSE 0 END)
        +
        (CASE
          WHEN o.from_code IS NOT NULL
            AND o.from_held IS NULL
            AND o.from_code NOT IN ('COLIS-PRETS', 'STAGING-OUT')
          THEN -ABS(o.qty) ELSE 0 END)
      ELSE o.qty
    END AS scope_delta
  FROM ordered o
),
running AS (
  SELECT
    id,
    SUM(scope_delta) OVER (
      PARTITION BY "tenantId", "variantId", "warehouseId"
      ORDER BY "createdAt" ASC, id ASC
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    )::int AS bal
  FROM scoped
)
UPDATE "InventoryMovement" m
SET "balanceAfter" = r.bal
FROM running r
WHERE m.id = r.id;

-- 4) Echo applied offsets (same shape as the report)
SELECT
  d."tenantId",
  t.slug AS tenant_slug,
  d."variantId",
  v.sku,
  d."warehouseId",
  w.name AS warehouse_name,
  d.computed,
  d.actual,
  d.offset
FROM _bal_reconcile_diff d
JOIN "Tenant" t ON t.id = d."tenantId"
JOIN "Variant" v ON v.id = d."variantId"
JOIN "Warehouse" w ON w.id = d."warehouseId"
ORDER BY ABS(d.offset) DESC;
