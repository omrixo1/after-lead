-- Phase 2: link a calendar event to an order / customer / supplier.
-- SHOW to product owner before applying. Do NOT apply from local.
-- App flag CALENDAR_EVENT_LINK_ENABLED stays false until this is on the DB
-- the local API uses (then schema.prisma + client regen + feature flag on).

ALTER TABLE "CalendarEvent"
  ADD COLUMN IF NOT EXISTS "linkedType" TEXT,
  ADD COLUMN IF NOT EXISTS "linkedId" TEXT;

CREATE INDEX IF NOT EXISTS "CalendarEvent_tenantId_linkedType_linkedId_idx"
  ON "CalendarEvent" ("tenantId", "linkedType", "linkedId");
