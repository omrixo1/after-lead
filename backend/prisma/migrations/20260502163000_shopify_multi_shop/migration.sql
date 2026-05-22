-- AlterTable
ALTER TABLE "ShopifyConnection" ADD COLUMN IF NOT EXISTS "label" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ShopifyConnection" ADD COLUMN IF NOT EXISTS "createdById" TEXT;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ShopifyConnection_createdById_fkey'
  ) THEN
    ALTER TABLE "ShopifyConnection"
      ADD CONSTRAINT "ShopifyConnection_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "ShopifyConnection_createdById_idx" ON "ShopifyConnection"("createdById");
