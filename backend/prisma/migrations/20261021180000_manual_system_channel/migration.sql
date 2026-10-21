-- Canal « Manuel » = canal système : exactement UN par tenant.
--
-- Bug corrigé : le semis paresseux (check-then-create) sur les lectures
-- recréait un « Manuel » à chaque requête concurrente après suppression.
-- Cette migration fusionne les doublons existants (commandes déplacées
-- vers le plus ancien, drapeau par défaut préservé), garantit l'existence
-- du canal système / de la boutique par défaut / de l'entrepôt principal /
-- des replis d'étapes / des règles de stock par défaut, puis pose les
-- contraintes uniques partielles qui rendent tout doublon impossible.
-- Le semis n'a ensuite lieu qu'au provisioning du tenant (+ les chemins
-- d'écriture qui résolvent le canal, via upsert idempotent).

-- 1) Masquage des filtres (fonctionnalité canal système).
ALTER TABLE "SalesChannel" ADD COLUMN "hiddenFromFilters" BOOLEAN NOT NULL DEFAULT false;

-- 2) Un seul défaut par tenant : dédupliquer AVANT les index uniques.
UPDATE "Boutique" b
SET "isDefault" = false
WHERE b."isDefault" = true
  AND EXISTS (
    SELECT 1 FROM "Boutique" o
    WHERE o."tenantId" = b."tenantId" AND o."isDefault" = true
      AND (o."createdAt", o."id") < (b."createdAt", b."id")
  );

UPDATE "SalesChannel" c
SET "isDefault" = false
WHERE c."isDefault" = true
  AND EXISTS (
    SELECT 1 FROM "SalesChannel" o
    WHERE o."tenantId" = c."tenantId" AND o."isDefault" = true
      AND (o."createdAt", o."id") < (c."createdAt", c."id")
  );

-- 3) Fusion des « Manuel » en double (actifs) : on garde le plus ancien.
-- 3a) Le gardé hérite du drapeau par défaut si un doublon l'avait.
WITH keepers AS (
  SELECT DISTINCT ON ("tenantId") "id", "tenantId"
  FROM "SalesChannel"
  WHERE "integration" = 'manual' AND "archivedAt" IS NULL
  ORDER BY "tenantId", "createdAt", "id"
)
UPDATE "SalesChannel" k
SET "isDefault" = true
FROM keepers kp
WHERE k."id" = kp."id" AND k."isDefault" = false
  AND EXISTS (
    SELECT 1 FROM "SalesChannel" d
    WHERE d."tenantId" = kp."tenantId" AND d."integration" = 'manual'
      AND d."archivedAt" IS NULL AND d."isDefault" = true AND d."id" <> kp."id"
  );

-- 3b) Si le Manuel gardé est le défaut, aucun autre canal du tenant ne l'est.
UPDATE "SalesChannel" o
SET "isDefault" = false
WHERE o."isDefault" = true AND o."integration" <> 'manual'
  AND EXISTS (
    SELECT 1 FROM "SalesChannel" k
    WHERE k."tenantId" = o."tenantId" AND k."integration" = 'manual'
      AND k."archivedAt" IS NULL AND k."isDefault" = true
  );

-- 3c) Les commandes des doublons rejoignent le Manuel gardé.
WITH keepers AS (
  SELECT DISTINCT ON ("tenantId") "id", "tenantId"
  FROM "SalesChannel"
  WHERE "integration" = 'manual' AND "archivedAt" IS NULL
  ORDER BY "tenantId", "createdAt", "id"
)
UPDATE "Order" o
SET "salesChannelId" = kp."id"
FROM "SalesChannel" d, keepers kp
WHERE o."salesChannelId" = d."id"
  AND d."tenantId" = kp."tenantId"
  AND d."integration" = 'manual' AND d."archivedAt" IS NULL
  AND d."id" <> kp."id";

-- 3d) Suppression des doublons (commandes déjà déplacées en 3c).
WITH keepers AS (
  SELECT DISTINCT ON ("tenantId") "id", "tenantId"
  FROM "SalesChannel"
  WHERE "integration" = 'manual' AND "archivedAt" IS NULL
  ORDER BY "tenantId", "createdAt", "id"
)
DELETE FROM "SalesChannel" d
USING keepers kp
WHERE d."tenantId" = kp."tenantId"
  AND d."integration" = 'manual' AND d."archivedAt" IS NULL
  AND d."id" <> kp."id";

-- 4) Tenant dont tous les « Manuel » sont archivés : réactiver le plus ancien.
UPDATE "SalesChannel" m
SET "archivedAt" = NULL, "active" = true
WHERE m."integration" = 'manual' AND m."archivedAt" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "SalesChannel" a
    WHERE a."tenantId" = m."tenantId" AND a."integration" = 'manual' AND a."archivedAt" IS NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM "SalesChannel" o
    WHERE o."tenantId" = m."tenantId" AND o."integration" = 'manual' AND o."archivedAt" IS NOT NULL
      AND (o."createdAt", o."id") < (m."createdAt", m."id")
  );

-- 5) Filets boutique : en créer une si le tenant n'en a aucune (depuis
--    Entreprise), sinon promouvoir la plus ancienne en défaut si aucune
--    ne l'est.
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
LEFT JOIN "TenantCompany" c ON c."tenantId" = t."id"
WHERE NOT EXISTS (SELECT 1 FROM "Boutique" b WHERE b."tenantId" = t."id");

UPDATE "Boutique" b
SET "isDefault" = true
WHERE b."isDefault" = false
  AND NOT EXISTS (
    SELECT 1 FROM "Boutique" d WHERE d."tenantId" = b."tenantId" AND d."isDefault" = true
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Boutique" o
    WHERE o."tenantId" = b."tenantId" AND (o."createdAt", o."id") < (b."createdAt", b."id")
  );

-- 6) Filet canal système : créer le « Manuel » des tenants qui n'en ont
--    aucun actif, sous la boutique par défaut (défaut seulement si le
--    tenant n'a encore aucun canal par défaut).
INSERT INTO "SalesChannel" ("id", "tenantId", "boutiqueId", "name", "integration", "connectionId", "logo", "isDefault", "active", "createdAt", "updatedAt")
SELECT
  'c' || replace(gen_random_uuid()::text, '-', ''),
  b."tenantId",
  b."id",
  'Manuel',
  'manual',
  NULL,
  NULL,
  NOT EXISTS (SELECT 1 FROM "SalesChannel" dc WHERE dc."tenantId" = b."tenantId" AND dc."isDefault" = true),
  true,
  now(),
  now()
FROM "Boutique" b
WHERE b."isDefault" = true
  AND NOT EXISTS (
    SELECT 1 FROM "SalesChannel" m
    WHERE m."tenantId" = b."tenantId" AND m."integration" = 'manual' AND m."archivedAt" IS NULL
  );

-- 7) Filet entrepôt principal pour les tenants sans aucun entrepôt.
INSERT INTO "Warehouse" ("id", "tenantId", "name", "code", "isDefault", "active", "priority", "createdAt", "updatedAt")
SELECT
  'w' || replace(gen_random_uuid()::text, '-', ''),
  t."id",
  'Entrepôt principal',
  'MAIN',
  true,
  true,
  0,
  now(),
  now()
FROM "Tenant" t
WHERE NOT EXISTS (SELECT 1 FROM "Warehouse" w WHERE w."tenantId" = t."id");

-- 8) Étapes repli système (cachées) : dédupliquer par (tenant, statut),
--    commandes déplacées vers la plus ancienne, puis filet des manquantes.
WITH keepers AS (
  SELECT DISTINCT ON ("tenantId", "globalStatus") "id", "tenantId", "globalStatus"
  FROM "OrderStage"
  WHERE "hidden" = true
  ORDER BY "tenantId", "globalStatus", "createdAt", "id"
)
UPDATE "Order" o
SET "stageId" = kp."id"
FROM "OrderStage" d, keepers kp
WHERE o."stageId" = d."id"
  AND d."tenantId" = kp."tenantId" AND d."globalStatus" = kp."globalStatus"
  AND d."hidden" = true AND d."id" <> kp."id";

WITH keepers AS (
  SELECT DISTINCT ON ("tenantId", "globalStatus") "id", "tenantId", "globalStatus"
  FROM "OrderStage"
  WHERE "hidden" = true
  ORDER BY "tenantId", "globalStatus", "createdAt", "id"
)
DELETE FROM "OrderStage" d
USING keepers kp
WHERE d."tenantId" = kp."tenantId" AND d."globalStatus" = kp."globalStatus"
  AND d."hidden" = true AND d."id" <> kp."id";

INSERT INTO "OrderStage" ("id", "tenantId", "name", "description", "color", "globalStatus", "position", "enabled", "isDefault", "hidden", "createdAt", "updatedAt")
SELECT
  's' || replace(gen_random_uuid()::text, '-', ''),
  t."id",
  v."name",
  '',
  v."color",
  v."status"::"OrderStatus",
  v."position",
  true,
  false,
  true,
  now(),
  now()
FROM "Tenant" t
CROSS JOIN (VALUES
  ('PENDING', 'En attente', '#d97706', 9010),
  ('POSTPONED', 'Reportée', '#ea580c', 9020),
  ('CONFIRMED', 'Confirmée', '#2563eb', 9030),
  ('AT_FULFILLMENT', 'Envoyée au fulfillment', '#0284c7', 9040),
  ('AWAITING_STOCK', 'Attente stock', '#7c3aed', 9050),
  ('PACKING', 'En préparation', '#4f46e5', 9060),
  ('READY_TO_SHIP', 'Prêt à expédier', '#4f46e5', 9070),
  ('SHIPPED', 'Expédiée', '#0284c7', 9080),
  ('OUT_FOR_DELIVERY', 'En livraison', '#0891b2', 9090),
  ('DELIVERY_FAILED', 'Échec livraison', '#dc2626', 9100),
  ('DELIVERED', 'Livrée', '#16a34a', 9110),
  ('PAID', 'Payée', '#059669', 9120),
  ('RETURN_IN_TRANSIT', 'Retour en cours', '#e11d48', 9130),
  ('RETURNED', 'Retournée', '#78716c', 9140),
  ('CANCELLED', 'Annulée', '#dc2626', 9150),
  ('UNREACHABLE', 'Injoignable', '#78716c', 9160),
  ('ON_HOLD', 'En pause', '#a16207', 9170),
  ('PARTIALLY_DELIVERED', 'Partiellement livrée', '#65a30d', 9180),
  ('LOST', 'Perdue', '#44403c', 9190),
  ('STORE_PICKUP', 'Retrait sur place', '#0d9488', 9200),
  ('RETURN_REQUESTED', 'Retour demandé', '#e11d48', 9210),
  ('EXCHANGE_REQUESTED', 'Échange demandé', '#c026d3', 9220),
  ('RETURN_QC', 'Contrôle retour', '#9f1239', 9230)
) v("status", "name", "color", "position")
WHERE NOT EXISTS (
  SELECT 1 FROM "OrderStage" s
  WHERE s."tenantId" = t."id" AND s."hidden" = true
    AND s."globalStatus" = v."status"::"OrderStatus"
);

-- 9) Règles de stock par défaut : dédupliquer (tenant, statut, action),
--    puis semer les 6 règles des tenants qui n'en ont aucune.
DELETE FROM "StockRule" d
WHERE d."isDefault" = true AND d."triggerStatus" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "StockRule" o
    WHERE o."tenantId" = d."tenantId" AND o."isDefault" = true
      AND o."triggerStatus" = d."triggerStatus" AND o."action" = d."action"
      AND (o."createdAt", o."id") < (d."createdAt", d."id")
  );

INSERT INTO "StockRule" ("id", "tenantId", "triggerStatus", "action", "position", "isDefault", "enabled", "undoPrevious", "createdAt", "updatedAt")
SELECT
  'r' || replace(gen_random_uuid()::text, '-', ''),
  t."id",
  v."status"::"OrderStatus",
  v."action",
  v."position",
  true,
  true,
  false,
  now(),
  now()
FROM "Tenant" t
CROSS JOIN (VALUES
  ('CONFIRMED', 'RESERVE', 10),
  ('SHIPPED', 'DEDUCT', 20),
  ('DELIVERY_FAILED', 'NONE', 30),
  ('CANCELLED', 'RESTOCK', 40),
  ('RETURN_QC', 'TO_QC', 50),
  ('RETURNED', 'RESTOCK', 60)
) v("status", "action", "position")
WHERE NOT EXISTS (SELECT 1 FROM "StockRule" r WHERE r."tenantId" = t."id");

-- 10) Contraintes uniques partielles : les doublons deviennent impossibles.
CREATE UNIQUE INDEX "SalesChannel_tenant_manual_active_key" ON "SalesChannel"("tenantId") WHERE "integration" = 'manual' AND "archivedAt" IS NULL;
CREATE UNIQUE INDEX "SalesChannel_tenant_default_key" ON "SalesChannel"("tenantId") WHERE "isDefault" = true;
CREATE UNIQUE INDEX "Boutique_tenant_default_key" ON "Boutique"("tenantId") WHERE "isDefault" = true;
CREATE UNIQUE INDEX "OrderStage_tenant_status_hidden_key" ON "OrderStage"("tenantId", "globalStatus") WHERE "hidden" = true;
CREATE UNIQUE INDEX "StockRule_tenant_default_rule_key" ON "StockRule"("tenantId", "triggerStatus", "action") WHERE "isDefault" = true AND "triggerStatus" IS NOT NULL;
