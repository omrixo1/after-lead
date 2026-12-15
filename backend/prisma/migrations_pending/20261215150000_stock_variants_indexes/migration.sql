-- Apply outside a transaction (psql): each statement is its own COMMIT.
-- Prisma migrate deploy cannot run CONCURRENTLY inside a transaction — apply by hand:
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f this file
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Order_tenantId_status_confirmedAt_idx" ON "Order" ("tenantId", "status", "confirmedAt");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "InventoryMovement_tenantId_variantId_idx" ON "InventoryMovement" ("tenantId", "variantId");
