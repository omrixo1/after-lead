-- Phase 2.2 — carrier assignment rules (additive).
-- Match dims null = wildcard. priority: lower = higher precedence.
-- targetNone = Sans transporteur; else carrierAccountId (Intigo / Shipper / internal).
-- Do NOT apply from local against Supabase until approved; GitHub deploy runs migrate deploy.

CREATE TABLE "CarrierAssignmentRule" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 100,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "governorate" TEXT,
  "delegation" TEXT,
  "warehouseId" TEXT,
  "boutiqueId" TEXT,
  "carrierAccountId" TEXT,
  "targetNone" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CarrierAssignmentRule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CarrierAssignmentRule_target_chk" CHECK (
    ("targetNone" = true AND "carrierAccountId" IS NULL)
    OR ("targetNone" = false AND "carrierAccountId" IS NOT NULL)
  ),
  CONSTRAINT "CarrierAssignmentRule_match_chk" CHECK (
    "governorate" IS NOT NULL
    OR "delegation" IS NOT NULL
    OR "warehouseId" IS NOT NULL
    OR "boutiqueId" IS NOT NULL
  )
);

CREATE INDEX "CarrierAssignmentRule_tenantId_active_priority_idx"
  ON "CarrierAssignmentRule" ("tenantId", "active", "priority");
CREATE INDEX "CarrierAssignmentRule_tenantId_warehouseId_idx"
  ON "CarrierAssignmentRule" ("tenantId", "warehouseId");
CREATE INDEX "CarrierAssignmentRule_tenantId_boutiqueId_idx"
  ON "CarrierAssignmentRule" ("tenantId", "boutiqueId");
CREATE INDEX "CarrierAssignmentRule_tenantId_governorate_idx"
  ON "CarrierAssignmentRule" ("tenantId", "governorate");

ALTER TABLE "CarrierAssignmentRule"
  ADD CONSTRAINT "CarrierAssignmentRule_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CarrierAssignmentRule"
  ADD CONSTRAINT "CarrierAssignmentRule_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CarrierAssignmentRule"
  ADD CONSTRAINT "CarrierAssignmentRule_boutiqueId_fkey"
  FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CarrierAssignmentRule"
  ADD CONSTRAINT "CarrierAssignmentRule_carrierAccountId_fkey"
  FOREIGN KEY ("carrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
