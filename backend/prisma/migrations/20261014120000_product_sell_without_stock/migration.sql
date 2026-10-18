-- AlterTable
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "sellWithoutStock" BOOLEAN NOT NULL DEFAULT false;
