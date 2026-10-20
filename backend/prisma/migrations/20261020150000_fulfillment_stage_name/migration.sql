-- Nom par défaut d’une étape = nom du statut système. « Chez le fulfillment »
-- sous « Envoyée au fulfillment » prêtait à confusion ; on ne touche que
-- l’étape par défaut encore au nom d’origine.
UPDATE "OrderStage" SET name = 'Envoyée au fulfillment'
WHERE "isDefault" = true AND "globalStatus" = 'AT_FULFILLMENT' AND name = 'Chez le fulfillment';
