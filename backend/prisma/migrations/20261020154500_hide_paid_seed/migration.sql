-- « Payée » ne fait pas partie du jeu marchand par défaut : son étape semée
-- (non renommée) devient le repli système caché du statut PAID.
UPDATE "OrderStage"
SET "hidden" = true, "isDefault" = false, "position" = 9120
WHERE "globalStatus" = 'PAID' AND "isDefault" = true AND "name" = 'Payée' AND "hidden" = false;
