-- Backfill CodOrderConfirmation.tenantId from ChannelIntegration
UPDATE "CodOrderConfirmation" c
SET "tenantId" = ci."tenantId"
FROM "ChannelIntegration" ci
WHERE c."channelIntegrationId" = ci.id
  AND c."tenantId" IS NULL;

-- Backfill from shopDomain + Shopify channel when possible
UPDATE "CodOrderConfirmation" c
SET "tenantId" = ci."tenantId"
FROM "ChannelIntegration" ci
WHERE c."tenantId" IS NULL
  AND c."shopDomain" IS NOT NULL
  AND ci."shopDomain" = c."shopDomain"
  AND ci."type" = 'SHOPIFY';

-- Backfill InventoryMovement.tenantId from UniversalOrder
UPDATE "InventoryMovement" m
SET "tenantId" = u."tenantId"
FROM "UniversalOrder" u
WHERE m."universalOrderId" = u.id
  AND m."tenantId" IS NULL;

-- Backfill InventoryMovement.tenantId from InventoryItem
UPDATE "InventoryMovement" m
SET "tenantId" = i."tenantId"
FROM "InventoryItem" i
WHERE m."inventoryItemId" = i.id
  AND m."tenantId" IS NULL
  AND i."tenantId" IS NOT NULL;
