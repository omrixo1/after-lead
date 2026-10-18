-- ChannelProduct: 1 ERP Product par (connectionId, externalProductId)
CREATE TABLE IF NOT EXISTS "ChannelProduct" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "externalProductId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChannelProduct_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChannelProduct_connectionId_externalProductId_key"
  ON "ChannelProduct"("connectionId", "externalProductId");

CREATE INDEX IF NOT EXISTS "ChannelProduct_productId_idx" ON "ChannelProduct"("productId");

DO $$ BEGIN
  ALTER TABLE "ChannelProduct"
    ADD CONSTRAINT "ChannelProduct_connectionId_fkey"
    FOREIGN KEY ("connectionId") REFERENCES "AppConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ChannelProduct"
    ADD CONSTRAINT "ChannelProduct_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Flag inventaire non suivi
ALTER TABLE "Variant" ADD COLUMN IF NOT EXISTS "inventoryTracked" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "ProductMapping_connectionId_externalProductId_idx"
  ON "ProductMapping"("connectionId", "externalProductId");

-- Backfill ChannelProduct depuis ProductMapping existants (1er productId par couple)
INSERT INTO "ChannelProduct" ("id", "connectionId", "externalProductId", "productId", "createdAt", "updatedAt")
SELECT
  md5(m."connectionId" || ':' || m."externalProductId"),
  m."connectionId",
  m."externalProductId",
  (array_agg(v."productId" ORDER BY p."createdAt" ASC))[1],
  NOW(),
  NOW()
FROM "ProductMapping" m
JOIN "Variant" v ON v."id" = m."variantId"
JOIN "Product" p ON p."id" = v."productId"
WHERE m."externalProductId" IS NOT NULL
  AND m."variantId" IS NOT NULL
GROUP BY m."connectionId", m."externalProductId"
ON CONFLICT ("connectionId", "externalProductId") DO NOTHING;
