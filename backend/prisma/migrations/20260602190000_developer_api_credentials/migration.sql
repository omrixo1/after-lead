-- Developer API credentials table (HMAC auth, scopes, IP allowlist)

CREATE TABLE "DeveloperApiCredential" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "apiKey" VARCHAR(128) NOT NULL,
    "signingSecretEnc" TEXT NOT NULL,
    "scopes" JSONB NOT NULL DEFAULT '["ORDERS","PRODUCTS"]',
    "allowedIps" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "DeveloperApiCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeveloperApiCredential_apiKey_key" ON "DeveloperApiCredential"("apiKey");
CREATE INDEX "DeveloperApiCredential_tenantId_idx" ON "DeveloperApiCredential"("tenantId");

ALTER TABLE "DeveloperApiCredential" ADD CONSTRAINT "DeveloperApiCredential_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
