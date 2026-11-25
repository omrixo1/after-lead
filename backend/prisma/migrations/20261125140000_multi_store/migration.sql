-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "restrictStores" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "selectedBoutiqueId" TEXT;

-- AlterTable
ALTER TABLE "Boutique" ADD COLUMN     "color" TEXT,
ADD COLUMN     "confirmationScript" TEXT,
ADD COLUMN     "defaultCarrierAccountId" TEXT,
ADD COLUMN     "packageOpenDefault" BOOLEAN,
ADD COLUMN     "shippingFeeOverride" DECIMAL(12,3);

-- CreateTable
CREATE TABLE "MembershipStoreAccess" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "boutiqueId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipStoreAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MembershipStoreAccess_tenantId_boutiqueId_idx" ON "MembershipStoreAccess"("tenantId", "boutiqueId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipStoreAccess_membershipId_boutiqueId_key" ON "MembershipStoreAccess"("membershipId", "boutiqueId");

-- CreateIndex
CREATE INDEX "Order_tenantId_boutiqueId_status_createdAt_idx" ON "Order"("tenantId", "boutiqueId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_tenantId_boutiqueId_createdAt_idx" ON "Order"("tenantId", "boutiqueId", "createdAt");

-- CreateIndex
CREATE INDEX "FinanceExpense_tenantId_boutiqueId_date_idx" ON "FinanceExpense"("tenantId", "boutiqueId", "date");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_selectedBoutiqueId_fkey" FOREIGN KEY ("selectedBoutiqueId") REFERENCES "Boutique"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipStoreAccess" ADD CONSTRAINT "MembershipStoreAccess_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipStoreAccess" ADD CONSTRAINT "MembershipStoreAccess_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipStoreAccess" ADD CONSTRAINT "MembershipStoreAccess_boutiqueId_fkey" FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Boutique" ADD CONSTRAINT "Boutique_defaultCarrierAccountId_fkey" FOREIGN KEY ("defaultCarrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill (additive): carry each user's last store filter into the workspace membership,
-- only when the boutique belongs to that membership's workspace.
UPDATE "Membership" m
SET "selectedBoutiqueId" = up."selectedBoutiqueId"
FROM "UserPreference" up
JOIN "Boutique" b ON b."id" = up."selectedBoutiqueId"
WHERE up."userId" = m."userId"
  AND b."tenantId" = m."tenantId"
  AND m."selectedBoutiqueId" IS NULL;
