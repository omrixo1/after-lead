-- Calendrier: manual events, reminder deliveries, editable public holidays.
-- Additive only. NOT applied yet — wait for explicit OK + backup before migrate.

-- ── Manual / team calendar events ──────────────────────────────────────────
CREATE TABLE "CalendarEvent" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "boutiqueId" TEXT,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3),
  "allDay" BOOLEAN NOT NULL DEFAULT false,
  "location" TEXT,
  -- personal | team
  "calendar" TEXT NOT NULL DEFAULT 'personal',
  -- membership ids (JSON string[])
  "attendeeMembershipIds" JSONB NOT NULL DEFAULT '[]',
  -- minutes before start (JSON number[])
  "reminderMinutes" JSONB NOT NULL DEFAULT '[]',
  -- RRULE fragment: FREQ=DAILY|WEEKLY|MONTHLY;UNTIL=…  or null / empty = none
  "recurrence" TEXT,
  -- info | warning | success | caution | critical | neutral | violet
  "colour" TEXT NOT NULL DEFAULT 'info',
  -- private | team
  "visibility" TEXT NOT NULL DEFAULT 'team',
  -- event | task
  "kind" TEXT NOT NULL DEFAULT 'event',
  "taskDone" BOOLEAN NOT NULL DEFAULT false,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),

  CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CalendarEvent_tenantId_startAt_idx" ON "CalendarEvent"("tenantId", "startAt");
CREATE INDEX "CalendarEvent_tenantId_calendar_startAt_idx" ON "CalendarEvent"("tenantId", "calendar", "startAt");
CREATE INDEX "CalendarEvent_tenantId_createdByUserId_idx" ON "CalendarEvent"("tenantId", "createdByUserId");

ALTER TABLE "CalendarEvent"
  ADD CONSTRAINT "CalendarEvent_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarEvent"
  ADD CONSTRAINT "CalendarEvent_boutiqueId_fkey"
  FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Reminder fire-once log ─────────────────────────────────────────────────
CREATE TABLE "CalendarReminderDelivery" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "reminderMinutes" INTEGER NOT NULL,
  "occurrenceStart" TIMESTAMP(3) NOT NULL,
  "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CalendarReminderDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CalendarReminderDelivery_uniq"
  ON "CalendarReminderDelivery"("eventId", "userId", "reminderMinutes", "occurrenceStart");
CREATE INDEX "CalendarReminderDelivery_tenantId_userId_idx"
  ON "CalendarReminderDelivery"("tenantId", "userId");

ALTER TABLE "CalendarReminderDelivery"
  ADD CONSTRAINT "CalendarReminderDelivery_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarReminderDelivery"
  ADD CONSTRAINT "CalendarReminderDelivery_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Editable holidays / closed days (prefill Gregorian; lunar per year) ────
CREATE TABLE "CalendarHoliday" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  -- YYYY-MM-DD in Africa/Tunis
  "date" DATE NOT NULL,
  "title" TEXT NOT NULL,
  -- public | custom
  "kind" TEXT NOT NULL DEFAULT 'public',
  -- true = lunar / variable; admin enters each year (no guessed dates)
  "lunar" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CalendarHoliday_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CalendarHoliday_tenantId_date_title_key"
  ON "CalendarHoliday"("tenantId", "date", "title");
CREATE INDEX "CalendarHoliday_tenantId_date_idx" ON "CalendarHoliday"("tenantId", "date");

ALTER TABLE "CalendarHoliday"
  ADD CONSTRAINT "CalendarHoliday_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
