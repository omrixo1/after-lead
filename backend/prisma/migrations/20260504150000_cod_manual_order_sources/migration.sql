-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN "codManualOrderSources" JSONB NOT NULL DEFAULT '["Instagram","Facebook","WhatsApp","TikTok","Téléphone"]'::jsonb;
