-- Dotations préparateurs + colis prêts (pré-colisage sans commande).
-- Additif, sauf l’étape 7 (index unique mouvements commande restreint) — approuvée.

-- 1. Emplacements « Chez <préparateur> »
ALTER TABLE "WarehouseLocation" ADD COLUMN "heldByUserId" TEXT;
CREATE UNIQUE INDEX "WarehouseLocation_warehouseId_heldByUserId_key"
  ON "WarehouseLocation"("warehouseId", "heldByUserId");

-- 2. Dotations
CREATE TYPE "WmsHandoutStatus" AS ENUM ('OPEN', 'CLOSED');

CREATE TABLE "WmsHandout" (
  "id"             TEXT NOT NULL,
  "tenantId"       TEXT NOT NULL,
  "warehouseId"    TEXT NOT NULL,
  "workerUserId"   TEXT NOT NULL,
  "locationId"     TEXT NOT NULL,
  "shiftDate"      DATE NOT NULL,
  "shift"          TEXT NOT NULL,
  "status"         "WmsHandoutStatus" NOT NULL DEFAULT 'OPEN',
  "openedByUserId" TEXT,
  "openedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedByUserId" TEXT,
  "closedAt"       TIMESTAMP(3),
  "closeNote"      TEXT,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WmsHandout_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WmsHandout_one_open_per_worker_uidx"
  ON "WmsHandout"("tenantId", "workerUserId") WHERE "status" = 'OPEN';
CREATE INDEX "WmsHandout_tenantId_warehouseId_shiftDate_idx" ON "WmsHandout"("tenantId", "warehouseId", "shiftDate");
CREATE INDEX "WmsHandout_tenantId_status_idx" ON "WmsHandout"("tenantId", "status");
ALTER TABLE "WmsHandout" ADD CONSTRAINT "WmsHandout_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsHandout" ADD CONSTRAINT "WmsHandout_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsHandout" ADD CONSTRAINT "WmsHandout_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "WarehouseLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WmsHandoutLine" (
  "id"                 TEXT NOT NULL,
  "handoutId"          TEXT NOT NULL,
  "variantId"          TEXT NOT NULL,
  "qtyTaken"           INTEGER NOT NULL DEFAULT 0,
  "qtyPrepacked"       INTEGER NOT NULL DEFAULT 0,
  "qtyReturnedGood"    INTEGER NOT NULL DEFAULT 0,
  "qtyReturnedDamaged" INTEGER NOT NULL DEFAULT 0,
  "qtyLost"            INTEGER NOT NULL DEFAULT 0,
  "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"          TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WmsHandoutLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WmsHandoutLine_qty_check" CHECK (
    "qtyTaken" >= 0 AND "qtyPrepacked" >= 0 AND "qtyReturnedGood" >= 0
    AND "qtyReturnedDamaged" >= 0 AND "qtyLost" >= 0
    AND "qtyPrepacked" + "qtyReturnedGood" + "qtyReturnedDamaged" + "qtyLost" <= "qtyTaken")
);
CREATE UNIQUE INDEX "WmsHandoutLine_handoutId_variantId_key" ON "WmsHandoutLine"("handoutId", "variantId");
ALTER TABLE "WmsHandoutLine" ADD CONSTRAINT "WmsHandoutLine_handoutId_fkey"
  FOREIGN KEY ("handoutId") REFERENCES "WmsHandout"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsHandoutLine" ADD CONSTRAINT "WmsHandoutLine_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Modèles de colis prêts
CREATE TABLE "WmsPackTemplate" (
  "id"              TEXT NOT NULL,
  "tenantId"        TEXT NOT NULL,
  "code"            TEXT NOT NULL,
  "name"            TEXT NOT NULL,
  "signature"       TEXT NOT NULL,
  "active"          BOOLEAN NOT NULL DEFAULT true,
  "createdByUserId" TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WmsPackTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WmsPackTemplate_tenantId_code_key" ON "WmsPackTemplate"("tenantId", "code");
CREATE UNIQUE INDEX "WmsPackTemplate_tenantId_signature_key" ON "WmsPackTemplate"("tenantId", "signature");
ALTER TABLE "WmsPackTemplate" ADD CONSTRAINT "WmsPackTemplate_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WmsPackTemplateLine" (
  "id"         TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "variantId"  TEXT NOT NULL,
  "qty"        INTEGER NOT NULL,
  CONSTRAINT "WmsPackTemplateLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WmsPackTemplateLine_qty_check" CHECK ("qty" > 0)
);
CREATE UNIQUE INDEX "WmsPackTemplateLine_templateId_variantId_key" ON "WmsPackTemplateLine"("templateId", "variantId");
CREATE INDEX "WmsPackTemplateLine_variantId_idx" ON "WmsPackTemplateLine"("variantId");
ALTER TABLE "WmsPackTemplateLine" ADD CONSTRAINT "WmsPackTemplateLine_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "WmsPackTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPackTemplateLine" ADD CONSTRAINT "WmsPackTemplateLine_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Stock de colis prêts, journal et réservations commande
CREATE TABLE "WmsPrepackStock" (
  "id"          TEXT NOT NULL,
  "tenantId"    TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "templateId"  TEXT NOT NULL,
  "qtyParcels"  INTEGER NOT NULL DEFAULT 0,
  "qtyReserved" INTEGER NOT NULL DEFAULT 0,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WmsPrepackStock_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WmsPrepackStock_qty_check" CHECK (
    "qtyParcels" >= 0 AND "qtyReserved" >= 0 AND "qtyReserved" <= "qtyParcels")
);
CREATE UNIQUE INDEX "WmsPrepackStock_warehouseId_templateId_key" ON "WmsPrepackStock"("warehouseId", "templateId");
CREATE INDEX "WmsPrepackStock_tenantId_idx" ON "WmsPrepackStock"("tenantId");
ALTER TABLE "WmsPrepackStock" ADD CONSTRAINT "WmsPrepackStock_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackStock" ADD CONSTRAINT "WmsPrepackStock_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackStock" ADD CONSTRAINT "WmsPrepackStock_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "WmsPackTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WmsPrepackBatch" (
  "id"           TEXT NOT NULL,
  "tenantId"     TEXT NOT NULL,
  "warehouseId"  TEXT NOT NULL,
  "templateId"   TEXT NOT NULL,
  "kind"         TEXT NOT NULL,
  "parcels"      INTEGER NOT NULL,
  "handoutId"    TEXT,
  "workerUserId" TEXT,
  "actorUserId"  TEXT,
  "note"         TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WmsPrepackBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WmsPrepackBatch_parcels_check" CHECK ("parcels" > 0)
);
CREATE INDEX "WmsPrepackBatch_tenantId_createdAt_idx" ON "WmsPrepackBatch"("tenantId", "createdAt");
CREATE INDEX "WmsPrepackBatch_tenantId_workerUserId_createdAt_idx" ON "WmsPrepackBatch"("tenantId", "workerUserId", "createdAt");
CREATE INDEX "WmsPrepackBatch_handoutId_idx" ON "WmsPrepackBatch"("handoutId");
ALTER TABLE "WmsPrepackBatch" ADD CONSTRAINT "WmsPrepackBatch_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackBatch" ADD CONSTRAINT "WmsPrepackBatch_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackBatch" ADD CONSTRAINT "WmsPrepackBatch_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "WmsPackTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackBatch" ADD CONSTRAINT "WmsPrepackBatch_handoutId_fkey"
  FOREIGN KEY ("handoutId") REFERENCES "WmsHandout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TYPE "WmsPrepackAllocationStatus" AS ENUM ('RESERVED', 'USED', 'RELEASED');

CREATE TABLE "WmsPrepackAllocation" (
  "id"           TEXT NOT NULL,
  "tenantId"     TEXT NOT NULL,
  "orderId"      TEXT NOT NULL,
  "warehouseId"  TEXT NOT NULL,
  "templateId"   TEXT NOT NULL,
  "status"       "WmsPrepackAllocationStatus" NOT NULL DEFAULT 'RESERVED',
  "reservedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "usedAt"       TIMESTAMP(3),
  "usedByUserId" TEXT,
  "releasedAt"   TIMESTAMP(3),
  "updatedAt"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WmsPrepackAllocation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WmsPrepackAllocation_order_live_uidx"
  ON "WmsPrepackAllocation"("orderId") WHERE "status" IN ('RESERVED', 'USED');
CREATE INDEX "WmsPrepackAllocation_orderId_idx" ON "WmsPrepackAllocation"("orderId");
CREATE INDEX "WmsPrepackAllocation_tenantId_status_idx" ON "WmsPrepackAllocation"("tenantId", "status");
CREATE INDEX "WmsPrepackAllocation_tenantId_usedAt_idx" ON "WmsPrepackAllocation"("tenantId", "usedAt");
ALTER TABLE "WmsPrepackAllocation" ADD CONSTRAINT "WmsPrepackAllocation_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackAllocation" ADD CONSTRAINT "WmsPrepackAllocation_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsPrepackAllocation" ADD CONSTRAINT "WmsPrepackAllocation_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "WmsPackTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Lien mouvement → dotation
ALTER TABLE "InventoryMovement" ADD COLUMN "handoutId" TEXT;
CREATE INDEX "InventoryMovement_handoutId_idx" ON "InventoryMovement"("handoutId");
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_handoutId_fkey"
  FOREIGN KEY ("handoutId") REFERENCES "WmsHandout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 6. Déclarations de casse
CREATE TYPE "WmsDamageSource" AS ENUM ('PICK', 'PACK', 'HANDOUT_RETURN', 'PREPACK');
CREATE TYPE "WmsDamageStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

CREATE TABLE "WmsDamageReport" (
  "id"               TEXT NOT NULL,
  "tenantId"         TEXT NOT NULL,
  "warehouseId"      TEXT NOT NULL,
  "variantId"        TEXT NOT NULL,
  "locationId"       TEXT,
  "qty"              INTEGER NOT NULL,
  "source"           "WmsDamageSource" NOT NULL,
  "reasonCode"       TEXT NOT NULL,
  "note"             TEXT,
  "photoStorageKey"  TEXT,
  "photoMimeType"    TEXT,
  "orderId"          TEXT,
  "handoutId"        TEXT,
  "reportedByUserId" TEXT,
  "status"           "WmsDamageStatus" NOT NULL DEFAULT 'PENDING',
  "reviewedByUserId" TEXT,
  "reviewedAt"       TIMESTAMP(3),
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WmsDamageReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WmsDamageReport_qty_check" CHECK ("qty" > 0)
);
CREATE INDEX "WmsDamageReport_tenantId_status_createdAt_idx" ON "WmsDamageReport"("tenantId", "status", "createdAt");
CREATE INDEX "WmsDamageReport_handoutId_idx" ON "WmsDamageReport"("handoutId");
ALTER TABLE "WmsDamageReport" ADD CONSTRAINT "WmsDamageReport_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WmsDamageReport" ADD CONSTRAINT "WmsDamageReport_handoutId_fkey"
  FOREIGN KEY ("handoutId") REFERENCES "WmsHandout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7. Index unique mouvements commande : PICK et MOVE exclus (écrits directement, sans idempotence P2002).
DROP INDEX IF EXISTS "InventoryMovement_order_type_variant_cycle_uidx";
CREATE UNIQUE INDEX "InventoryMovement_order_type_variant_cycle_uidx"
  ON "InventoryMovement"("orderId", "type", "variantId", "reserveCycle")
  WHERE "orderId" IS NOT NULL AND "type" NOT IN ('PICK', 'MOVE');
