-- Distinction fiable : commande manuelle saisie déjà confirmée vs parcours agent.
ALTER TABLE "ManualCodOrder" ADD COLUMN "insertedAsPreConfirmed" BOOLEAN NOT NULL DEFAULT false;

-- Aligner les lignes commandes déjà exclues de la table COD (migration précédente).
UPDATE "ManualCodOrder" m
SET "insertedAsPreConfirmed" = TRUE
FROM "CodOrderConfirmation" c
WHERE c."shopDomain" = m."shopDomain"
  AND c."orderId" = CAST(m."syntheticOrderId" AS TEXT)
  AND c."excludeFromCodConfirmationList" = TRUE;
