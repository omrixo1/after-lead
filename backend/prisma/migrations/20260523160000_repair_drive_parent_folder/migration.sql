-- Réparation : parentFolderId manquant alors que 20260528120000_drive_folder_parent est déjà journalisée.
ALTER TABLE "DriveFolder" ADD COLUMN IF NOT EXISTS "parentFolderId" TEXT;

CREATE INDEX IF NOT EXISTS "DriveFolder_parentFolderId_idx" ON "DriveFolder"("parentFolderId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DriveFolder_parentFolderId_fkey'
  ) THEN
    ALTER TABLE "DriveFolder"
      ADD CONSTRAINT "DriveFolder_parentFolderId_fkey"
      FOREIGN KEY ("parentFolderId") REFERENCES "DriveFolder"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
