-- AlterTable
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "callAttempts" INTEGER NOT NULL DEFAULT 0;

-- Best-effort : au moins une tentative si déjà marqué « called ».
UPDATE "CodOrderConfirmation" SET "callAttempts" = 1 WHERE "status" = 'called' AND "callAttempts" = 0;
