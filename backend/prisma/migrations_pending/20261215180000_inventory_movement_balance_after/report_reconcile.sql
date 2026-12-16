-- Run AFTER migration.sql backfill on DIRECT_URL.
-- Compares final running balanceAfter vs current in-scope onHand per
-- (tenant, variant, warehouse). Review this report BEFORE apply_reconcile.sql.
--
-- in_scope(loc) := heldByUserId IS NULL AND code NOT IN ('COLIS-PRETS','STAGING-OUT')

WITH last_bal AS (
  SELECT DISTINCT ON (m."tenantId", m."variantId", m."warehouseId")
    m."tenantId",
    m."variantId",
    m."warehouseId",
    m."balanceAfter" AS computed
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
    COALESCE(a.actual, 0) - COALESCE(l.computed, 0) AS offset
  FROM last_bal l
  FULL OUTER JOIN actual a
    ON a."tenantId" = l."tenantId"
   AND a."variantId" = l."variantId"
   AND a."warehouseId" = l."warehouseId"
)
SELECT
  j."tenantId",
  t.slug AS tenant_slug,
  j."variantId",
  v.sku,
  p.title AS product_title,
  j."warehouseId",
  w.name AS warehouse_name,
  j.computed,
  j.actual,
  j.offset
FROM joined j
JOIN "Tenant" t ON t.id = j."tenantId"
JOIN "Variant" v ON v.id = j."variantId"
JOIN "Product" p ON p.id = v."productId"
JOIN "Warehouse" w ON w.id = j."warehouseId"
WHERE j.offset <> 0
ORDER BY ABS(j.offset) DESC, t.slug, v.sku, w.name;
