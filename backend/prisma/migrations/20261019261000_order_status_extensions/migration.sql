CREATE TYPE "OrderCancelReason" AS ENUM ('CUSTOMER', 'DUPLICATE', 'OUT_OF_STOCK', 'FRAUD', 'PRICING', 'OTHER');
CREATE TYPE "DeliveryFailureReason" AS ENUM ('CUSTOMER_UNAVAILABLE', 'WRONG_ADDRESS', 'REFUSED', 'CARRIER_DELAY', 'OTHER');
CREATE TYPE "OrderReturnReason" AS ENUM ('CHANGED_MIND', 'DAMAGED', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'PARTIAL_REFUSAL', 'OTHER');

ALTER TABLE "Order" ADD COLUMN "holdResumeStatus" "OrderStatus";
ALTER TABLE "Order" ADD COLUMN "holdKeptReservation" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN "cancelReason" "OrderCancelReason";
ALTER TABLE "Order" ADD COLUMN "deliveryFailureReason" "DeliveryFailureReason";
ALTER TABLE "Order" ADD COLUMN "returnReason" "OrderReturnReason";
ALTER TABLE "Order" ADD COLUMN "exchangeOfOrderId" TEXT;
ALTER TABLE "Order" ADD COLUMN "deliveryRescheduleAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "carrierClaim" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN "amountCollected" DECIMAL(12,3);
ALTER TABLE "Order" ADD COLUMN "partialAccepted" JSONB;

CREATE INDEX "Order_exchangeOfOrderId_idx" ON "Order"("exchangeOfOrderId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_exchangeOfOrderId_fkey" FOREIGN KEY ("exchangeOfOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "OrderStage" ("id", "tenantId", "name", "description", "color", "globalStatus", "position", "enabled", "isDefault", "allTeams", "createdAt", "updatedAt")
SELECT
  md5(t.id || ':' || s.status),
  t.id,
  s.name,
  '',
  s.color,
  s.status::"OrderStatus",
  s.position,
  true,
  true,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
CROSS JOIN (VALUES
  ('ON_HOLD', 'En pause', '#a16207', 170),
  ('AWAITING_PAYMENT', 'Attente paiement', '#b45309', 180),
  ('PARTIALLY_DELIVERED', 'Partiellement livrées', '#65a30d', 190),
  ('LOST', 'Perdues', '#44403c', 200),
  ('REFUNDED', 'Remboursées', '#0f766e', 210)
) AS s(status, name, color, position)
WHERE NOT EXISTS (
  SELECT 1 FROM "OrderStage" existing
  WHERE existing."tenantId" = t.id AND existing."globalStatus" = s.status::"OrderStatus" AND existing."isDefault" = true
);
