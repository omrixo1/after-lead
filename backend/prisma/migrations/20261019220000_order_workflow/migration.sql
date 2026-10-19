-- Étapes personnalisées, équipes, et rattachement des commandes existantes.

CREATE TABLE "WorkTeam" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkTeam_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkTeamMember" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "WorkTeamMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrderStage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL,
    "globalStatus" "OrderStatus" NOT NULL,
    "position" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "allTeams" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderStage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrderStageTeam" (
    "stageId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    CONSTRAINT "OrderStageTeam_pkey" PRIMARY KEY ("stageId","teamId")
);

CREATE TABLE "ConfirmationOutcomeStage" (
    "tenantId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    CONSTRAINT "ConfirmationOutcomeStage_pkey" PRIMARY KEY ("tenantId","outcome")
);

ALTER TABLE "Order" ADD COLUMN "stageId" TEXT;

CREATE UNIQUE INDEX "WorkTeam_tenantId_name_key" ON "WorkTeam"("tenantId", "name");
CREATE INDEX "WorkTeam_tenantId_idx" ON "WorkTeam"("tenantId");
CREATE UNIQUE INDEX "WorkTeamMember_teamId_userId_key" ON "WorkTeamMember"("teamId", "userId");
CREATE INDEX "WorkTeamMember_userId_idx" ON "WorkTeamMember"("userId");
CREATE INDEX "OrderStage_tenantId_position_idx" ON "OrderStage"("tenantId", "position");
CREATE INDEX "OrderStage_tenantId_globalStatus_idx" ON "OrderStage"("tenantId", "globalStatus");
CREATE UNIQUE INDEX "OrderStage_one_default_per_status" ON "OrderStage"("tenantId", "globalStatus") WHERE "isDefault" = true;
CREATE INDEX "OrderStageTeam_teamId_idx" ON "OrderStageTeam"("teamId");
CREATE INDEX "ConfirmationOutcomeStage_stageId_idx" ON "ConfirmationOutcomeStage"("stageId");
CREATE INDEX "Order_tenantId_stageId_idx" ON "Order"("tenantId", "stageId");

ALTER TABLE "WorkTeam" ADD CONSTRAINT "WorkTeam_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkTeamMember" ADD CONSTRAINT "WorkTeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "WorkTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkTeamMember" ADD CONSTRAINT "WorkTeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderStage" ADD CONSTRAINT "OrderStage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderStageTeam" ADD CONSTRAINT "OrderStageTeam_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "OrderStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderStageTeam" ADD CONSTRAINT "OrderStageTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "WorkTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConfirmationOutcomeStage" ADD CONSTRAINT "ConfirmationOutcomeStage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConfirmationOutcomeStage" ADD CONSTRAINT "ConfirmationOutcomeStage_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "OrderStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "OrderStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "OrderStage" ("id", "tenantId", "name", "description", "color", "globalStatus", "position", "enabled", "isDefault", "allTeams", "createdAt", "updatedAt")
SELECT
  md5(t.id || ':' || s.status),
  t.id,
  s.name,
  '',
  s.color,
  s.status::"OrderStatus",
  s.position,
  true,
  true,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
CROSS JOIN (VALUES
  ('PENDING', 'En attente', '#d97706', 10),
  ('POSTPONED', 'Reportées', '#ea580c', 20),
  ('CONFIRMED', 'Confirmées', '#2563eb', 30),
  ('AT_FULFILLMENT', 'Chez le fulfillment', '#0284c7', 40),
  ('AWAITING_STOCK', 'Attente stock', '#7c3aed', 50),
  ('PACKING', 'En préparation', '#4f46e5', 60),
  ('READY_TO_SHIP', 'Prêt à expédier', '#4f46e5', 70),
  ('SHIPPED', 'Expédiées', '#0284c7', 80),
  ('OUT_FOR_DELIVERY', 'En livraison', '#0891b2', 90),
  ('DELIVERY_FAILED', 'Échec livraison', '#dc2626', 100),
  ('DELIVERED', 'Livrées', '#16a34a', 110),
  ('PAID', 'Payées', '#059669', 120),
  ('RETURN_IN_TRANSIT', 'Retour en cours', '#e11d48', 130),
  ('RETURNED', 'Retournées', '#78716c', 140),
  ('CANCELLED', 'Annulées', '#dc2626', 150),
  ('UNREACHABLE', 'Injoignables', '#78716c', 160)
) AS s(status, name, color, position);

UPDATE "Order" o
SET "stageId" = s.id
FROM "OrderStage" s
WHERE s."tenantId" = o."tenantId"
  AND s."globalStatus" = o.status
  AND s."isDefault" = true
  AND o."stageId" IS NULL;
