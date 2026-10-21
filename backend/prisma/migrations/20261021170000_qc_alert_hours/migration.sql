-- Alerte contrôle qualité : seuil (heures) au-delà duquel un article
-- bloqué en QC apparaît en alerte dans la Supervision. Défaut 48 h.
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN "qcAlertHours" INTEGER NOT NULL DEFAULT 48;
