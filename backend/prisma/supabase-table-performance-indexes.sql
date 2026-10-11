-- SQL de vérification/exécution Supabase pour les tables ERP rapides.
CREATE INDEX IF NOT EXISTS "UniversalOrder_tenantId_firstSeenAt_idx"
  ON "UniversalOrder"("tenantId", "firstSeenAt" DESC);

CREATE INDEX IF NOT EXISTS "UniversalOrder_tenantId_firstSeenAt_id_idx"
  ON "UniversalOrder"("tenantId", "firstSeenAt" DESC, "id" DESC);

CREATE INDEX IF NOT EXISTS "CodOrderConfirmation_shopDomain_orderId_idx"
  ON "CodOrderConfirmation"("shopDomain", "orderId");

CREATE INDEX IF NOT EXISTS "InventoryItem_tenantId_updatedAt_idx"
  ON "InventoryItem"("tenantId", "updatedAt" DESC);

CREATE INDEX IF NOT EXISTS "InventoryItem_tenantId_updatedAt_id_idx"
  ON "InventoryItem"("tenantId", "updatedAt" DESC, "id" DESC);
