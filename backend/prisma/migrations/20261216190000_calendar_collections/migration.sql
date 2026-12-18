-- User-managed calendars (Calendrier › Calendriers).
-- Apply by hand on DIRECT_URL after review; keep models out of schema.prisma until applied.
-- Until then the merchant UI uses VITE_CALENDAR_COLLECTIONS_* + mock adapter (like HR).

-- 1) CalendarCollection
CREATE TABLE IF NOT EXISTS "CalendarCollection" (
  "id"            TEXT NOT NULL,
  "tenantId"      TEXT NOT NULL,
  -- Nullable + ON DELETE SET NULL: deleting a user must not cascade-delete
  -- tenant calendars (e.g. « Équipe »). Prefer reassign to tenant owner in app;
  -- SET NULL keeps the row if the owner is removed.
  "ownerUserId"   TEXT,
  "name"          TEXT NOT NULL,
  "color"         TEXT NOT NULL,
  "visibility"    TEXT NOT NULL DEFAULT 'PRIVATE',
  "memberUserIds" JSONB NOT NULL DEFAULT '[]',
  "sortOrder"     INTEGER NOT NULL DEFAULT 0,
  "isDefault"     BOOLEAN NOT NULL DEFAULT false,
  "deletedAt"     TIMESTAMP(3),
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CalendarCollection_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CalendarCollection_tenantId_ownerUserId_idx"
  ON "CalendarCollection"("tenantId", "ownerUserId");
CREATE INDEX IF NOT EXISTS "CalendarCollection_tenantId_deletedAt_idx"
  ON "CalendarCollection"("tenantId", "deletedAt");

DO $$ BEGIN
  ALTER TABLE "CalendarCollection"
    ADD CONSTRAINT "CalendarCollection_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CalendarCollection"
    ADD CONSTRAINT "CalendarCollection_ownerUserId_fkey"
    FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2) CalendarEvent.calendarId (nullable FK; keep legacy "calendar" string until cleanup)
ALTER TABLE "CalendarEvent"
  ADD COLUMN IF NOT EXISTS "calendarId" TEXT;

DO $$ BEGIN
  ALTER TABLE "CalendarEvent"
    ADD CONSTRAINT "CalendarEvent_calendarId_fkey"
    FOREIGN KEY ("calendarId") REFERENCES "CalendarCollection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "CalendarEvent_tenantId_calendarId_startAt_idx"
  ON "CalendarEvent"("tenantId", "calendarId", "startAt");

-- 3) CalendarUserPref — per-user colour / hide / order for app sources + custom calendars
CREATE TABLE IF NOT EXISTS "CalendarUserPref" (
  "id"         TEXT NOT NULL,
  "tenantId"   TEXT NOT NULL,
  "userId"     TEXT NOT NULL,
  "sourceKey"  TEXT NOT NULL,
  "color"      TEXT,
  "hidden"     BOOLEAN NOT NULL DEFAULT false,
  "sortOrder"  INTEGER NOT NULL DEFAULT 0,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CalendarUserPref_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CalendarUserPref_tenantId_userId_sourceKey_key"
  ON "CalendarUserPref"("tenantId", "userId", "sourceKey");
CREATE INDEX IF NOT EXISTS "CalendarUserPref_tenantId_userId_idx"
  ON "CalendarUserPref"("tenantId", "userId");

DO $$ BEGIN
  ALTER TABLE "CalendarUserPref"
    ADD CONSTRAINT "CalendarUserPref_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CalendarUserPref"
    ADD CONSTRAINT "CalendarUserPref_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4) Seed « Mes événements » per active membership user from legacy calendar='personal'
--    and one « Équipe » per tenant from calendar='team'.
--    Uses cuid-like ids via gen_random_uuid()::text (stable enough for backfill).

-- Équipe (one per tenant): owner = oldest OWNER/TENANT_ADMIN membership user, else any member.
INSERT INTO "CalendarCollection" (
  "id", "tenantId", "ownerUserId", "name", "color", "visibility",
  "memberUserIds", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'cc_team_' || t.id,
  t.id,
  COALESCE(
    (
      SELECT m."userId"
      FROM "Membership" m
      WHERE m."tenantId" = t.id
        AND m."role" IN ('OWNER', 'TENANT_ADMIN')
        AND m."disabledAt" IS NULL
      ORDER BY m."createdAt" ASC
      LIMIT 1
    ),
    (
      SELECT m."userId"
      FROM "Membership" m
      WHERE m."tenantId" = t.id AND m."disabledAt" IS NULL
      ORDER BY m."createdAt" ASC
      LIMIT 1
    )
  ),
  'Équipe',
  '#8a63f2',
  'TEAM',
  '[]'::jsonb,
  1,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
WHERE EXISTS (
  SELECT 1 FROM "Membership" m WHERE m."tenantId" = t.id AND m."disabledAt" IS NULL
)
  AND COALESCE(
    (
      SELECT m."userId"
      FROM "Membership" m
      WHERE m."tenantId" = t.id AND m."disabledAt" IS NULL
      ORDER BY m."createdAt" ASC
      LIMIT 1
    ),
    NULL
  ) IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

-- Mes événements (one per active membership user)
INSERT INTO "CalendarCollection" (
  "id", "tenantId", "ownerUserId", "name", "color", "visibility",
  "memberUserIds", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'cc_personal_' || m."tenantId" || '_' || m."userId",
  m."tenantId",
  m."userId",
  'Mes événements',
  '#2bb3d6',
  'PRIVATE',
  '[]'::jsonb,
  0,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Membership" m
WHERE m."disabledAt" IS NULL
ON CONFLICT ("id") DO NOTHING;

-- Backfill CalendarEvent.calendarId from legacy string
UPDATE "CalendarEvent" e
SET "calendarId" = 'cc_personal_' || e."tenantId" || '_' || e."createdByUserId"
WHERE e."calendar" = 'personal'
  AND e."calendarId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "CalendarCollection" c
    WHERE c.id = 'cc_personal_' || e."tenantId" || '_' || e."createdByUserId"
  );

UPDATE "CalendarEvent" e
SET "calendarId" = 'cc_team_' || e."tenantId"
WHERE e."calendar" = 'team'
  AND e."calendarId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "CalendarCollection" c WHERE c.id = 'cc_team_' || e."tenantId"
  );
