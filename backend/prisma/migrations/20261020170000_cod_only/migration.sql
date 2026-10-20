-- After Lead est COD uniquement : plus de prépayé ni de remboursé en ligne.
-- 1) Encaissement COD manuel (montant + référence) sur la commande.
ALTER TABLE "Order" ADD COLUMN "codCollectedAmount" DECIMAL(12,3);
ALTER TABLE "Order" ADD COLUMN "codCollectionRef" TEXT;

-- 2) isCod devient toujours vrai.
UPDATE "Order" SET "isCod" = true WHERE "isCod" = false;
ALTER TABLE "Order" ALTER COLUMN "isCod" SET DEFAULT true;

-- 3) Les commandes en Attente paiement repartent en En attente (PENDING),
--    avec une note interne ; leur étape devient celle du nouveau statut
--    (défaut visible, sinon repli caché, sinon première visible).
UPDATE "Order" AS o
SET "status" = 'PENDING',
    "stageId" = (
      SELECT v."id" FROM "OrderStage" AS v
      WHERE v."tenantId" = o."tenantId" AND v."globalStatus" = 'PENDING'
      ORDER BY (v."hidden" = false AND v."isDefault" = true) DESC, v."hidden" ASC, v."position" ASC
      LIMIT 1
    ),
    "internalNote" = TRIM(BOTH ' ' FROM CONCAT(COALESCE(o."internalNote", ''), ' [COD] Ancien statut : Attente paiement → En attente (paiement en ligne supprimé, COD uniquement).'))
WHERE o."status" = 'AWAITING_PAYMENT';

-- 4) Les commandes Remboursées deviennent Annulées (CANCELLED), avec note.
UPDATE "Order" AS o
SET "status" = 'CANCELLED',
    "cancelled" = true,
    "stageId" = (
      SELECT v."id" FROM "OrderStage" AS v
      WHERE v."tenantId" = o."tenantId" AND v."globalStatus" = 'CANCELLED'
      ORDER BY (v."hidden" = false AND v."isDefault" = true) DESC, v."hidden" ASC, v."position" ASC
      LIMIT 1
    ),
    "internalNote" = TRIM(BOTH ' ' FROM CONCAT(COALESCE(o."internalNote", ''), ' [COD] Ancien statut : Remboursée → Annulée (remboursement en ligne supprimé, COD uniquement).'))
WHERE o."status" = 'REFUNDED';

-- 5) Suppression des étapes des deux statuts retirés (semées, marchandes et
--    replis cachés). Les commandes déjà remappées n’y pointent plus ; le FK
--    passe les résidus à NULL.
DELETE FROM "OrderStage" WHERE "globalStatus" IN ('AWAITING_PAYMENT', 'REFUNDED');
