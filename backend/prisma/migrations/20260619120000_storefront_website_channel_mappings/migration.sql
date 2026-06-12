-- StorefrontProduct scoped per website; channel mappings keyed by channelIntegrationId + sourceVariantId.

ALTER TABLE "StorefrontProduct" ADD COLUMN "websiteId" TEXT;

UPDATE "StorefrontProduct" sp
SET "websiteId" = sub."websiteId"
FROM (
  SELECT DISTINCT ON (sp2."tenantId")
    sp2.id AS "productId",
    w.id AS "websiteId"
  FROM "StorefrontProduct" sp2
  INNER JOIN "Website" w ON w."tenantId" = sp2."tenantId"
  ORDER BY sp2."tenantId", w."createdAt" ASC
) sub
WHERE sp.id = sub."productId";

DELETE FROM "StorefrontProduct" WHERE "websiteId" IS NULL;

ALTER TABLE "StorefrontProduct" ALTER COLUMN "websiteId" SET NOT NULL;

DROP INDEX IF EXISTS "StorefrontProduct_tenantId_handle_key";

CREATE UNIQUE INDEX "StorefrontProduct_websiteId_handle_key" ON "StorefrontProduct"("websiteId", "handle");
CREATE UNIQUE INDEX "StorefrontProduct_websiteId_inventoryItemId_key" ON "StorefrontProduct"("websiteId", "inventoryItemId");
CREATE INDEX "StorefrontProduct_websiteId_idx" ON "StorefrontProduct"("websiteId");

ALTER TABLE "StorefrontProduct" ADD CONSTRAINT "StorefrontProduct_websiteId_fkey"
  FOREIGN KEY ("websiteId") REFERENCES "Website"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "ChannelProductMapping_channelIntegrationId_sourceVariantId_key"
  ON "ChannelProductMapping"("channelIntegrationId", "sourceVariantId");
