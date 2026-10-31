-- Additive: structured missing reason on pack lines (nullable).
ALTER TABLE "PackVerificationLine" ADD COLUMN IF NOT EXISTS "missingReason" TEXT;
