-- Canaux de vente & Boutiques (Réglages → Canaux).
-- Une Boutique (marque / unité commerciale) regroupe des SalesChannel.
-- Un canal connecté = une AppConnection. Les commandes portent
-- boutiqueId + salesChannelId.

CREATE TABLE "Boutique" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logo" TEXT,
    "labelName" TEXT,
    "senderPhone" TEXT,
    "senderAddress" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Boutique_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SalesChannel" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "boutiqueId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "integration" TEXT NOT NULL,
    "connectionId" TEXT,
    "logo" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesChannel_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Boutique_tenantId_idx" ON "Boutique"("tenantId");
CREATE INDEX "SalesChannel_tenantId_idx" ON "SalesChannel"("tenantId");
CREATE INDEX "SalesChannel_boutiqueId_idx" ON "SalesChannel"("boutiqueId");
CREATE UNIQUE INDEX "SalesChannel_connectionId_key" ON "SalesChannel"("connectionId");

ALTER TABLE "Boutique" ADD CONSTRAINT "Boutique_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesChannel" ADD CONSTRAINT "SalesChannel_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesChannel" ADD CONSTRAINT "SalesChannel_boutiqueId_fkey" FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesChannel" ADD CONSTRAINT "SalesChannel_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "AppConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "boutiqueId" TEXT;
ALTER TABLE "Order" ADD COLUMN "salesChannelId" TEXT;
CREATE INDEX "Order_boutiqueId_idx" ON "Order"("boutiqueId");
CREATE INDEX "Order_salesChannelId_idx" ON "Order"("salesChannelId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_boutiqueId_fkey" FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_salesChannelId_fkey" FOREIGN KEY ("salesChannelId") REFERENCES "SalesChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Données existantes ─────────────────────────────────────────────────────
-- 1) Une boutique par défaut par tenant, semée depuis Entreprise
--    (Nom commercial, sinon raison sociale, sinon nom du tenant).
INSERT INTO "Boutique" ("id", "tenantId", "name", "logo", "isDefault", "createdAt", "updatedAt")
SELECT
  'b' || replace(gen_random_uuid()::text, '-', ''),
  t."id",
  COALESCE(NULLIF(btrim(c."tradeName"), ''), NULLIF(btrim(c."legalName"), ''), t."name"),
  c."logo",
  true,
  now(),
  now()
FROM "Tenant" t
LEFT JOIN "TenantCompany" c ON c."tenantId" = t."id";

-- 2) Un canal par AppConnection existante, sous la boutique par défaut.
INSERT INTO "SalesChannel" ("id", "tenantId", "boutiqueId", "name", "integration", "connectionId", "isDefault", "active", "createdAt", "updatedAt")
SELECT
  'c' || replace(gen_random_uuid()::text, '-', ''),
  c."tenantId",
  b."id",
  c."name",
  c."provider",
  c."id",
  false,
  true,
  now(),
  now()
FROM "AppConnection" c
JOIN "Boutique" b ON b."tenantId" = c."tenantId" AND b."isDefault" = true;

-- 3) Un canal « Manuel » par défaut par tenant (commandes manuelles).
INSERT INTO "SalesChannel" ("id", "tenantId", "boutiqueId", "name", "integration", "connectionId", "isDefault", "active", "createdAt", "updatedAt")
SELECT
  'c' || replace(gen_random_uuid()::text, '-', ''),
  b."tenantId",
  b."id",
  'Manuel',
  'manual',
  NULL,
  true,
  true,
  now(),
  now()
FROM "Boutique" b
WHERE b."isDefault" = true;

-- 4) Commandes connectées → canal de leur connexion (+ sa boutique).
UPDATE "Order" o
SET "salesChannelId" = ch."id", "boutiqueId" = ch."boutiqueId"
FROM "SalesChannel" ch
WHERE o."connectionId" IS NOT NULL
  AND ch."connectionId" = o."connectionId";

-- 5) Toutes les autres commandes (manuelles…) → canal Manuel du tenant.
UPDATE "Order" o
SET "salesChannelId" = ch."id", "boutiqueId" = ch."boutiqueId"
FROM "SalesChannel" ch
WHERE o."salesChannelId" IS NULL
  AND ch."tenantId" = o."tenantId"
  AND ch."integration" = 'manual';
