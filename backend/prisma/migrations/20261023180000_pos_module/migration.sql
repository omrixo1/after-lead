-- Module Point de vente : caisses, clôtures, canal système « Point de vente ».

CREATE TABLE "PosRegister" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deviceKey" TEXT NOT NULL,
    "name" TEXT,
    "boutiqueId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "completionStageId" TEXT,
    "printReceipt" BOOLEAN NOT NULL DEFAULT true,
    "allowSellWithoutStock" BOOLEAN NOT NULL DEFAULT false,
    "defaultCustomerName" TEXT NOT NULL DEFAULT 'Client de passage',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosRegister_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PosCashClose" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deviceKey" TEXT NOT NULL,
    "sessionDate" DATE NOT NULL,
    "salesCount" INTEGER NOT NULL,
    "cashExpected" DECIMAL(12,3) NOT NULL,
    "cashCounted" DECIMAL(12,3) NOT NULL,
    "difference" DECIMAL(12,3) NOT NULL,
    "otherExpected" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "closedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosCashClose_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PosRegister_tenantId_deviceKey_key" ON "PosRegister"("tenantId", "deviceKey");
CREATE INDEX "PosRegister_tenantId_idx" ON "PosRegister"("tenantId");

CREATE UNIQUE INDEX "PosCashClose_tenantId_deviceKey_sessionDate_key" ON "PosCashClose"("tenantId", "deviceKey", "sessionDate");
CREATE INDEX "PosCashClose_tenantId_sessionDate_idx" ON "PosCashClose"("tenantId", "sessionDate");

ALTER TABLE "PosRegister" ADD CONSTRAINT "PosRegister_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PosRegister" ADD CONSTRAINT "PosRegister_boutiqueId_fkey" FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PosRegister" ADD CONSTRAINT "PosRegister_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PosRegister" ADD CONSTRAINT "PosRegister_completionStageId_fkey" FOREIGN KEY ("completionStageId") REFERENCES "OrderStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PosCashClose" ADD CONSTRAINT "PosCashClose_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Canal système Point de vente : un par tenant (hors archivés).
CREATE UNIQUE INDEX "SalesChannel_tenant_pos_system_uidx"
  ON "SalesChannel" ("tenantId")
  WHERE "integration" = 'pos' AND "archivedAt" IS NULL;

-- Semis du canal POS pour les tenants existants (boutique par défaut).
INSERT INTO "SalesChannel" ("id", "tenantId", "boutiqueId", "name", "integration", "isDefault", "active", "createdAt", "updatedAt")
SELECT
  md5(random()::text || clock_timestamp()::text || t."id"),
  t."id",
  b."id",
  'Point de vente',
  'pos',
  false,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
INNER JOIN "Boutique" b ON b."tenantId" = t."id" AND b."isDefault" = true
WHERE NOT EXISTS (
  SELECT 1 FROM "SalesChannel" c
  WHERE c."tenantId" = t."id" AND c."integration" = 'pos' AND c."archivedAt" IS NULL
);
