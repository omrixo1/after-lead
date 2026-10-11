ALTER TABLE "AppSettings"
ADD COLUMN "developerApiCredentials" JSONB NOT NULL DEFAULT '[]';
