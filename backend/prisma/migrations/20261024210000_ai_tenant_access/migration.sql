-- Accès Assistant IA par tenant (rôles / équipes / users + scopes données).
CREATE TABLE "AiTenantAccessConfig" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiTenantAccessConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiTenantAccessConfig_tenantId_key" ON "AiTenantAccessConfig"("tenantId");

ALTER TABLE "AiTenantAccessConfig" ADD CONSTRAINT "AiTenantAccessConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
