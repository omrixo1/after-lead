-- Mode colis prêts : confirmer sans colis prêt (réglage par espace de travail, défaut OFF = strict).
ALTER TABLE "TenantInventorySettings" ADD COLUMN "allowConfirmWithoutParcel" BOOLEAN NOT NULL DEFAULT false;
