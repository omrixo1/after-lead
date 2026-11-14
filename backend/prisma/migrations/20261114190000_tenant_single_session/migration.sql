-- Optional workspace setting: one active session per user (off by default).
ALTER TABLE "Tenant" ADD COLUMN "singleSessionPerUser" BOOLEAN NOT NULL DEFAULT false;
