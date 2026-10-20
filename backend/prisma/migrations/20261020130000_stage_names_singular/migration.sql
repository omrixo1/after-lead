-- Les étapes par défaut portent le libellé du statut global, au singulier.
-- On ne touche que les étapes par défaut encore au pluriel d’origine : un tenant
-- qui a renommé son étape la garde.
UPDATE "OrderStage" SET name = 'Reportée' WHERE "isDefault" = true AND "globalStatus" = 'POSTPONED' AND name = 'Reportées';
UPDATE "OrderStage" SET name = 'Confirmée' WHERE "isDefault" = true AND "globalStatus" = 'CONFIRMED' AND name = 'Confirmées';
UPDATE "OrderStage" SET name = 'Expédiée' WHERE "isDefault" = true AND "globalStatus" = 'SHIPPED' AND name = 'Expédiées';
UPDATE "OrderStage" SET name = 'Livrée' WHERE "isDefault" = true AND "globalStatus" = 'DELIVERED' AND name = 'Livrées';
UPDATE "OrderStage" SET name = 'Payée' WHERE "isDefault" = true AND "globalStatus" = 'PAID' AND name = 'Payées';
UPDATE "OrderStage" SET name = 'Retournée' WHERE "isDefault" = true AND "globalStatus" = 'RETURNED' AND name = 'Retournées';
UPDATE "OrderStage" SET name = 'Annulée' WHERE "isDefault" = true AND "globalStatus" = 'CANCELLED' AND name = 'Annulées';
UPDATE "OrderStage" SET name = 'Injoignable' WHERE "isDefault" = true AND "globalStatus" = 'UNREACHABLE' AND name = 'Injoignables';
UPDATE "OrderStage" SET name = 'Partiellement livrée' WHERE "isDefault" = true AND "globalStatus" = 'PARTIALLY_DELIVERED' AND name = 'Partiellement livrées';
UPDATE "OrderStage" SET name = 'Perdue' WHERE "isDefault" = true AND "globalStatus" = 'LOST' AND name = 'Perdues';
UPDATE "OrderStage" SET name = 'Remboursée' WHERE "isDefault" = true AND "globalStatus" = 'REFUNDED' AND name = 'Remboursées';
