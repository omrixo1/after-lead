-- Additive: packer instruction by format on a handout line (« Unité 10 · ×2 20 · ×3 10 »). One new table.

-- CreateTable
CREATE TABLE "WmsHandoutLinePlan" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bags" INTEGER NOT NULL,

    CONSTRAINT "WmsHandoutLinePlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WmsHandoutLinePlan_lineId_size_key" ON "WmsHandoutLinePlan"("lineId", "size");

-- AddForeignKey
ALTER TABLE "WmsHandoutLinePlan" ADD CONSTRAINT "WmsHandoutLinePlan_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "WmsHandoutLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
