-- CreateEnum
CREATE TYPE "WarehouseRackType" AS ENUM ('SHELVING', 'PALLET_RACK', 'FLOOR_AREA', 'BIN_WALL');

-- CreateTable
CREATE TABLE "WarehouseArea" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WarehouseArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseLocationSlot" (
    "locationId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "areaId" TEXT,
    "rackType" "WarehouseRackType" NOT NULL DEFAULT 'SHELVING',
    "aisle" TEXT NOT NULL,
    "rackNo" INTEGER NOT NULL,
    "levelNo" INTEGER NOT NULL,
    "binNo" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WarehouseLocationSlot_pkey" PRIMARY KEY ("locationId")
);

-- CreateTable
CREATE TABLE "WmsStructureSettings" (
    "tenantId" TEXT NOT NULL,
    "namingRule" TEXT NOT NULL DEFAULT '{aisle}-{rack}-{level}-{bin}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WmsStructureSettings_pkey" PRIMARY KEY ("tenantId")
);

-- CreateIndex
CREATE INDEX "WarehouseArea_tenantId_warehouseId_idx" ON "WarehouseArea"("tenantId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseArea_warehouseId_name_key" ON "WarehouseArea"("warehouseId", "name");

-- CreateIndex
CREATE INDEX "WarehouseLocationSlot_tenantId_warehouseId_idx" ON "WarehouseLocationSlot"("tenantId", "warehouseId");

-- CreateIndex
CREATE INDEX "WarehouseLocationSlot_areaId_idx" ON "WarehouseLocationSlot"("areaId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseLocationSlot_warehouseId_aisle_rackNo_levelNo_binN_key" ON "WarehouseLocationSlot"("warehouseId", "aisle", "rackNo", "levelNo", "binNo");

-- AddForeignKey
ALTER TABLE "WarehouseArea" ADD CONSTRAINT "WarehouseArea_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseLocationSlot" ADD CONSTRAINT "WarehouseLocationSlot_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "WarehouseLocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseLocationSlot" ADD CONSTRAINT "WarehouseLocationSlot_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "WarehouseArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
