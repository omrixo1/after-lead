-- Pack & Pick logistics workflow for confirmed non-FC orders.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PackStatus') THEN
    CREATE TYPE "PackStatus" AS ENUM (
      'PENDING_PACK',
      'PACKED',
      'ASSIGNED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'READY_FOR_PICKUP',
      'HANDED_TO_CARRIER',
      'CANCELLED'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "PackPickOrder" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "universalOrderId" TEXT NOT NULL,
  "fulfillmentType" "FulfillmentType" NOT NULL,
  "status" "PackStatus" NOT NULL DEFAULT 'PENDING_PACK',
  "packedAt" TIMESTAMP(3),
  "packedById" TEXT,
  "packedByName" TEXT,
  "packingNotes" TEXT,
  "assignedDriverId" TEXT,
  "assignedDriverName" TEXT,
  "assignedAt" TIMESTAMP(3),
  "pickedUpAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "deliverySignature" TEXT,
  "deliveryNotes" TEXT,
  "carrierName" TEXT,
  "trackingNumber" TEXT,
  "handedToCarrierAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PackPickOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PackPickOrder_universalOrderId_key" ON "PackPickOrder"("universalOrderId");
CREATE INDEX IF NOT EXISTS "PackPickOrder_tenantId_idx" ON "PackPickOrder"("tenantId");
CREATE INDEX IF NOT EXISTS "PackPickOrder_tenantId_status_idx" ON "PackPickOrder"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "PackPickOrder_assignedDriverId_idx" ON "PackPickOrder"("assignedDriverId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PackPickOrder_tenantId_fkey'
  ) THEN
    ALTER TABLE "PackPickOrder"
      ADD CONSTRAINT "PackPickOrder_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PackPickOrder_universalOrderId_fkey'
  ) THEN
    ALTER TABLE "PackPickOrder"
      ADD CONSTRAINT "PackPickOrder_universalOrderId_fkey"
      FOREIGN KEY ("universalOrderId") REFERENCES "UniversalOrder"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
