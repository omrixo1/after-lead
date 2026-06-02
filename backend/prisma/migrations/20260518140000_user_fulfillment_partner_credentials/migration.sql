CREATE TABLE IF NOT EXISTS "UserFulfillmentPartnerCredential" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "apiKey" TEXT NOT NULL,
    "apiBaseUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserFulfillmentPartnerCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserFulfillmentPartnerCredential_userId_partnerId_key"
  ON "UserFulfillmentPartnerCredential"("userId", "partnerId");

CREATE INDEX IF NOT EXISTS "UserFulfillmentPartnerCredential_userId_idx"
  ON "UserFulfillmentPartnerCredential"("userId");

CREATE INDEX IF NOT EXISTS "UserFulfillmentPartnerCredential_partnerId_idx"
  ON "UserFulfillmentPartnerCredential"("partnerId");

ALTER TABLE "UserFulfillmentPartnerCredential" ADD CONSTRAINT "UserFulfillmentPartnerCredential_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
