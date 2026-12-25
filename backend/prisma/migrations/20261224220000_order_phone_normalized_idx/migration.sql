-- Confirmation 48 h same-phone lookup: Order(tenantId, phoneNormalized, createdAt).
-- Order currently has only customerPhone (formats vary). This adds a stored
-- normalized phone, backfills it, then indexes tenant + phone + createdAt.
--
-- Backfill writes existing prod rows: apply only after explicit OK.
-- CREATE INDEX CONCURRENTLY cannot run inside a Prisma transaction — apply by hand:
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f this file
-- Keep phoneNormalized and the @@index out of schema.prisma until the DB has them.

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "phoneNormalized" TEXT;

UPDATE "Order"
SET "phoneNormalized" = CASE
  WHEN regexp_replace(COALESCE("customerPhone", ''), '[^0-9]', '', 'g') = '' THEN NULL
  WHEN regexp_replace("customerPhone", '[^0-9]', '', 'g') LIKE '216%'
    AND length(regexp_replace("customerPhone", '[^0-9]', '', 'g')) >= 11
    THEN '+' || regexp_replace("customerPhone", '[^0-9]', '', 'g')
  WHEN length(regexp_replace("customerPhone", '[^0-9]', '', 'g')) = 8
    THEN '+216' || regexp_replace("customerPhone", '[^0-9]', '', 'g')
  WHEN regexp_replace("customerPhone", '[^0-9]', '', 'g') LIKE '0%'
    AND length(regexp_replace("customerPhone", '[^0-9]', '', 'g')) = 9
    THEN '+216' || substr(regexp_replace("customerPhone", '[^0-9]', '', 'g'), 2)
  ELSE '+' || regexp_replace("customerPhone", '[^0-9]', '', 'g')
END
WHERE "phoneNormalized" IS NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Order_tenantId_phoneNormalized_createdAt_idx"
  ON "Order" ("tenantId", "phoneNormalized", "createdAt");
