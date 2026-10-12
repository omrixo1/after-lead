CREATE TABLE "PlatformCompany" (
    "id" TEXT NOT NULL DEFAULT 'platform',
    "legalName" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "taxId" TEXT NOT NULL DEFAULT '',
    "addressLine" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformCompany_pkey" PRIMARY KEY ("id")
);

INSERT INTO "PlatformCompany" ("id", "updatedAt") VALUES ('platform', CURRENT_TIMESTAMP);
