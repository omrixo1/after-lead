-- Utilisateurs & Équipes : présence, remplaçants, permissions d’équipe, accès étapes.
ALTER TABLE "Membership" ADD COLUMN "available" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "TenantInvitation" ADD COLUMN "teamIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "WorkTeam" ADD COLUMN "permissions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "WorkTeam" ADD COLUMN "restrictStages" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "TeamStageAccess" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "canView" BOOLEAN NOT NULL DEFAULT false,
    "canManage" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "TeamStageAccess_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TeamStageAccess_teamId_stageId_key" ON "TeamStageAccess"("teamId", "stageId");
CREATE INDEX "TeamStageAccess_stageId_idx" ON "TeamStageAccess"("stageId");
ALTER TABLE "TeamStageAccess" ADD CONSTRAINT "TeamStageAccess_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "WorkTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamStageAccess" ADD CONSTRAINT "TeamStageAccess_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "OrderStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MembershipBackup" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "backupUserId" TEXT NOT NULL,
    CONSTRAINT "MembershipBackup_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MembershipBackup_tenantId_userId_backupUserId_key" ON "MembershipBackup"("tenantId", "userId", "backupUserId");
CREATE INDEX "MembershipBackup_tenantId_backupUserId_idx" ON "MembershipBackup"("tenantId", "backupUserId");
ALTER TABLE "MembershipBackup" ADD CONSTRAINT "MembershipBackup_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipBackup" ADD CONSTRAINT "MembershipBackup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipBackup" ADD CONSTRAINT "MembershipBackup_backupUserId_fkey" FOREIGN KEY ("backupUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TenantPresenceSetting" (
    "tenantId" TEXT NOT NULL,
    "autoAbsentEnabled" BOOLEAN NOT NULL DEFAULT false,
    "idleMinutes" INTEGER NOT NULL DEFAULT 15,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TenantPresenceSetting_pkey" PRIMARY KEY ("tenantId")
);
ALTER TABLE "TenantPresenceSetting" ADD CONSTRAINT "TenantPresenceSetting_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
