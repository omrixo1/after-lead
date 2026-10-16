-- QR shipping tokens + manifests + COURIER role

ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'COURIER';

CREATE TYPE "ShippingManifestStatus" AS ENUM ('OPEN', 'CLOSED', 'IN_TRANSIT', 'DONE');

CREATE TABLE "OrderScanToken" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedById" TEXT,

    CONSTRAINT "OrderScanToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrderScanToken_tokenHash_key" ON "OrderScanToken"("tokenHash");
CREATE INDEX "OrderScanToken_tenantId_orderId_idx" ON "OrderScanToken"("tenantId", "orderId");
CREATE INDEX "OrderScanToken_orderId_revokedAt_idx" ON "OrderScanToken"("orderId", "revokedAt");

ALTER TABLE "OrderScanToken" ADD CONSTRAINT "OrderScanToken_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderScanToken" ADD CONSTRAINT "OrderScanToken_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ShippingManifest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "ShippingManifestStatus" NOT NULL DEFAULT 'OPEN',
    "courierUserId" TEXT,
    "courierAccessHash" TEXT,
    "note" TEXT,
    "scanTokenHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "ShippingManifest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShippingManifest_courierAccessHash_key" ON "ShippingManifest"("courierAccessHash");
CREATE UNIQUE INDEX "ShippingManifest_scanTokenHash_key" ON "ShippingManifest"("scanTokenHash");
CREATE UNIQUE INDEX "ShippingManifest_tenantId_code_key" ON "ShippingManifest"("tenantId", "code");
CREATE INDEX "ShippingManifest_tenantId_status_idx" ON "ShippingManifest"("tenantId", "status");
CREATE INDEX "ShippingManifest_courierUserId_idx" ON "ShippingManifest"("courierUserId");

ALTER TABLE "ShippingManifest" ADD CONSTRAINT "ShippingManifest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ShippingManifestItem" (
    "id" TEXT NOT NULL,
    "manifestId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scannedById" TEXT,

    CONSTRAINT "ShippingManifestItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ShippingManifestItem_manifestId_orderId_key" ON "ShippingManifestItem"("manifestId", "orderId");
CREATE INDEX "ShippingManifestItem_orderId_idx" ON "ShippingManifestItem"("orderId");

ALTER TABLE "ShippingManifestItem" ADD CONSTRAINT "ShippingManifestItem_manifestId_fkey" FOREIGN KEY ("manifestId") REFERENCES "ShippingManifest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShippingManifestItem" ADD CONSTRAINT "ShippingManifestItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
