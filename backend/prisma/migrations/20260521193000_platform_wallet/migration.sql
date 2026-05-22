-- CreateTable
CREATE TABLE "PlatformWallet" (
    "id" TEXT NOT NULL DEFAULT 'platform',
    "balanceTnd" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'TND',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformWalletTransaction" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL DEFAULT 'platform',
    "tenantId" TEXT,
    "type" "WalletTransactionType" NOT NULL,
    "direction" "WalletTransactionDirection" NOT NULL,
    "amountTnd" DECIMAL(14,3) NOT NULL,
    "balanceAfterTnd" DECIMAL(14,3) NOT NULL,
    "note" VARCHAR(500),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformWalletTransaction_pkey" PRIMARY KEY ("id")
);

-- Seed singleton wallet
INSERT INTO "PlatformWallet" ("id", "balanceTnd", "currency", "createdAt", "updatedAt")
VALUES ('platform', 0, 'TND', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- CreateIndex
CREATE INDEX "PlatformWalletTransaction_tenantId_createdAt_idx" ON "PlatformWalletTransaction"("tenantId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PlatformWalletTransaction_walletId_createdAt_idx" ON "PlatformWalletTransaction"("walletId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PlatformWalletTransaction_createdAt_idx" ON "PlatformWalletTransaction"("createdAt" DESC);

-- AddForeignKey
ALTER TABLE "PlatformWalletTransaction" ADD CONSTRAINT "PlatformWalletTransaction_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "PlatformWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformWalletTransaction" ADD CONSTRAINT "PlatformWalletTransaction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformWalletTransaction" ADD CONSTRAINT "PlatformWalletTransaction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
