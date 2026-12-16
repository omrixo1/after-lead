-- Run AFTER migration.sql backfill on DIRECT_URL.
-- Lists variant+warehouse ledgers where warehouse-available balance went negative
-- (real data issues — do not hide; investigate before treating history as clean).

SELECT
  m."tenantId",
  t.slug AS tenant_slug,
  m."variantId",
  v.sku,
  p.title AS product_title,
  m."warehouseId",
  w.name AS warehouse_name,
  MIN(m."balanceAfter") AS min_bal,
  COUNT(*) FILTER (WHERE m."balanceAfter" < 0) AS neg_rows,
  COUNT(*) AS rows
FROM "InventoryMovement" m
JOIN "Tenant" t ON t.id = m."tenantId"
JOIN "Variant" v ON v.id = m."variantId"
JOIN "Product" p ON p.id = v."productId"
JOIN "Warehouse" w ON w.id = m."warehouseId"
WHERE m."balanceAfter" IS NOT NULL
  AND m."balanceAfter" < 0
GROUP BY 1, 2, 3, 4, 5, 6, 7
ORDER BY min_bal ASC, neg_rows DESC;
