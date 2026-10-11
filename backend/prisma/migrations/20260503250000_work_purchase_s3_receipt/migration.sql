-- Reçus : stockage S3 (clé objet) au lieu du disque local.
ALTER TABLE "WorkPurchase" ADD COLUMN "receiptS3Key" TEXT;

ALTER TABLE "WorkPurchase" DROP COLUMN "receiptFileName";
