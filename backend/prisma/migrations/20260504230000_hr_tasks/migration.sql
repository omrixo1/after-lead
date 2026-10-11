-- CreateTable
CREATE TABLE "HrTask" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "priceTnd" DECIMAL(12,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HrTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HrTask_updatedAt_idx" ON "HrTask"("updatedAt");
