-- Achats professionnels / notes de frais (reçu fichier optionnel sur disque côté API).
CREATE TABLE "WorkPurchase" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "motive" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "spentAt" TIMESTAMP(3) NOT NULL,
    "amountTnd" DECIMAL(12,3) NOT NULL,
    "receiptFileName" TEXT,
    "receiptMime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkPurchase_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkPurchase_userId_spentAt_idx" ON "WorkPurchase"("userId", "spentAt");

ALTER TABLE "WorkPurchase" ADD CONSTRAINT "WorkPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
