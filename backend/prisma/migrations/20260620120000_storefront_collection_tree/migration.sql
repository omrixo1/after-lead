-- Hiérarchie catégories vitrine (2 niveaux max — appliqué côté application).
ALTER TABLE "StorefrontCollection" ADD COLUMN "parentId" TEXT;

CREATE INDEX "StorefrontCollection_parentId_idx" ON "StorefrontCollection"("parentId");

ALTER TABLE "StorefrontCollection"
  ADD CONSTRAINT "StorefrontCollection_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "StorefrontCollection"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
