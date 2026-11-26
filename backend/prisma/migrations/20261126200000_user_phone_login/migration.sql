-- Connexion par téléphone + « changer à la première connexion ».
-- Additif : 1 colonne avec défaut constant (pas de réécriture de table) + 1 index unique.
-- Vérifié en lecture seule sur la prod : aucun téléphone en doublon (les NULL ne comptent pas pour l'unicité).

-- AlterTable
ALTER TABLE "User" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");
