-- Secret brut pour réimpression du même QR ; restauration des tokens révoqués à tort.
ALTER TABLE "OrderScanToken" ADD COLUMN IF NOT EXISTS "rawToken" TEXT;

-- Réactive le token le plus récent par commande encore en expédition.
WITH ranked AS (
  SELECT
    t.id,
    ROW_NUMBER() OVER (PARTITION BY t."orderId" ORDER BY t."createdAt" DESC) AS rn
  FROM "OrderScanToken" t
  INNER JOIN "Order" o ON o.id = t."orderId"
  WHERE o."shipmentSyncedAt" IS NOT NULL
    AND o.cancelled = false
    AND o.status <> 'CANCELLED'::"OrderStatus"
),
latest AS (
  SELECT id FROM ranked WHERE rn = 1
)
UPDATE "OrderScanToken"
SET "revokedAt" = NULL
WHERE id IN (SELECT id FROM latest);

-- Un seul token actif par commande (les plus anciens restent révoqués).
WITH ranked AS (
  SELECT
    t.id,
    ROW_NUMBER() OVER (PARTITION BY t."orderId" ORDER BY t."createdAt" DESC) AS rn
  FROM "OrderScanToken" t
  WHERE t."revokedAt" IS NULL
)
UPDATE "OrderScanToken"
SET "revokedAt" = NOW()
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);
