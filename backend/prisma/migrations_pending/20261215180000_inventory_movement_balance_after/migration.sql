-- InventoryMovement.balanceAfter = « Disponible entrepôt » after this row
-- (locations with heldByUserId IS NULL AND code NOT IN ('COLIS-PRETS','STAGING-OUT')).
-- Apply by hand on DIRECT_URL after review; then prisma migrate resolve --applied.
-- Keep balanceAfter out of schema.prisma until applied.

-- 1) Column (nullable until backfill completes)
ALTER TABLE "InventoryMovement"
  ADD COLUMN IF NOT EXISTS "balanceAfter" INTEGER;

-- 2) Forward backfill per (tenantId, variantId, warehouseId)
--    Seed = 0 before first movement; walk ASC by createdAt, id.
--    Scope delta:
--      in_scope(loc) := loc present AND heldByUserId IS NULL
--                       AND code NOT IN ('COLIS-PRETS','STAGING-OUT')
--      When from/to locations exist: (±ABS(qty) by side in/out of scope)
--      RESERVE / RELEASE: 0 (reserved only, not onHand)
--      Else (no locations): signed qty
WITH ordered AS (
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

-- 3) Report: variants/warehouses where balance went negative (real data issues — do not hide)
--    Run after backfill; review before treating as clean history.
-- SELECT m."tenantId", m."variantId", m."warehouseId", v.sku, MIN(m."balanceAfter") AS min_bal, COUNT(*) FILTER (WHERE m."balanceAfter" < 0) AS neg_rows
-- FROM "InventoryMovement" m
-- JOIN "Variant" v ON v.id = m."variantId"
-- WHERE m."balanceAfter" IS NOT NULL AND m."balanceAfter" < 0
-- GROUP BY 1, 2, 3, 4
-- ORDER BY min_bal ASC;
