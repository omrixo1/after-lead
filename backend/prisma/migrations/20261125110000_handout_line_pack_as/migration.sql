-- Handout line: optional packer instruction "À emballer en" (unit / pack ×N). Additive, nullable.
ALTER TABLE "WmsHandoutLine" ADD COLUMN "packAs" INTEGER;
ALTER TABLE "WmsHandoutLine" ADD CONSTRAINT "WmsHandoutLine_packAs_check" CHECK ("packAs" IS NULL OR "packAs" >= 1);
