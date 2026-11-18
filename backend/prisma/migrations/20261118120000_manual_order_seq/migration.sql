-- Sequential numbers for manual orders (#M{n}).
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "manualOrderSeq" INTEGER NOT NULL DEFAULT 0;
