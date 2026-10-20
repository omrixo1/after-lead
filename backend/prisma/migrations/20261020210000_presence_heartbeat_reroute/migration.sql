-- Étape 4 : heartbeat de présence, absence automatique et journal de reroutage.
ALTER TABLE "Membership" ADD COLUMN "lastSeenAt" TIMESTAMP(3);
ALTER TABLE "Membership" ADD COLUMN "absentAuto" BOOLEAN NOT NULL DEFAULT false;

-- Journal des réacheminements d’assignation vers un remplaçant.
CREATE TABLE "AssignmentRerouteLog" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT,
  "fromUserId" TEXT NOT NULL,
  "toUserId" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT 'ABSENT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssignmentRerouteLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AssignmentRerouteLog_tenantId_fromUserId_idx" ON "AssignmentRerouteLog"("tenantId", "fromUserId");
CREATE INDEX "AssignmentRerouteLog_tenantId_createdAt_idx" ON "AssignmentRerouteLog"("tenantId", "createdAt");
