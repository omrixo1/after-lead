-- AlterTable
ALTER TABLE "UserPreference"
ADD COLUMN "fontScale" TEXT NOT NULL DEFAULT 'normal',
ADD COLUMN "cardDensity" TEXT NOT NULL DEFAULT 'comfortable',
ADD COLUMN "sidebarSize" TEXT NOT NULL DEFAULT 'normal',
ADD COLUMN "contentWidth" TEXT NOT NULL DEFAULT 'wide';
