-- WMS Phase 1c — ENFORCE NOT NULL (à n’appliquer QU’APRÈS dry-run prod OK).
-- Copier ce dossier vers prisma/migrations/ puis `prisma migrate deploy`.
-- Ne PAS livrer en prod avant validation dump restauré.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "InventoryLevel" WHERE "locationId" IS NULL) THEN
    RAISE EXCEPTION 'Cannot enforce NOT NULL: null locationId remain — run backfill first';
  END IF;
END $$;

ALTER TABLE "InventoryLevel" ALTER COLUMN "locationId" SET NOT NULL;
