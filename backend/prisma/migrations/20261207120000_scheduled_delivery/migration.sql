-- Confirmer · livrer plus tard: customer confirmed, delivery from a later date.
-- Additive only: nullable columns / constant defaults (metadata-only on Postgres 11+).

ALTER TABLE "Order"
  ADD COLUMN "deliveryNotBefore" DATE,
  ADD COLUMN "recallBeforeShip" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "scheduleReleasedAt" TIMESTAMP(3);

-- Release job + « Programmées » tab: scheduled orders of a workspace by date.
CREATE INDEX "Order_tenantId_deliveryNotBefore_idx" ON "Order"("tenantId", "deliveryNotBefore");

-- Réglages › Livraison: « Préparer les commandes programmées X jour(s) avant ».
ALTER TABLE "TenantShippingSettings"
  ADD COLUMN "scheduledPrepLeadDays" INTEGER NOT NULL DEFAULT 1;
