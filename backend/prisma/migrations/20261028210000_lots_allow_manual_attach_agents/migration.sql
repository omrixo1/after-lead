-- Agents : mise en lot manuelle (sans scan) désactivée par défaut.
ALTER TABLE "TenantShippingSettings"
  ADD COLUMN IF NOT EXISTS "lotsAllowManualAttachForAgents" BOOLEAN NOT NULL DEFAULT false;
