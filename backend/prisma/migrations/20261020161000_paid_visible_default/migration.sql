-- « Payée » (PAID) rejoint le jeu marchand par défaut, juste après « Livrée ».
-- 1) Ré-affiche l’étape PAID semée (nom d’origine, jamais renommée) là où le
--    marchand n’a pas déjà une étape PAID visible. Elle devient le défaut du
--    statut et se place juste après l’étape « Livrée » du tenant.
UPDATE "OrderStage" AS s
SET "hidden" = false,
    "isDefault" = true,
    "enabled" = true,
    "position" = COALESCE(
      (SELECT MIN(d."position") FROM "OrderStage" AS d
        WHERE d."tenantId" = s."tenantId" AND d."globalStatus" = 'DELIVERED' AND d."hidden" = false),
      110
    ) + 5
WHERE s."id" IN (
    -- Une seule étape semée par tenant (il peut exister aussi le repli caché).
    SELECT DISTINCT ON (v."tenantId") v."id"
    FROM "OrderStage" AS v
    WHERE v."globalStatus" = 'PAID' AND v."hidden" = true AND v."name" = 'Payée'
    ORDER BY v."tenantId", v."position" ASC, v."createdAt" ASC
  )
  AND NOT EXISTS (
    SELECT 1 FROM "OrderStage" AS v
    WHERE v."tenantId" = s."tenantId" AND v."globalStatus" = 'PAID' AND v."hidden" = false
  );

-- 2) Les commandes PAID encore sur le repli caché rejoignent l’étape visible
--    du statut (la par défaut si elle existe, sinon la première affichée).
UPDATE "Order" AS o
SET "stageId" = pick."id"
FROM "OrderStage" AS h
JOIN LATERAL (
  SELECT v."id" FROM "OrderStage" AS v
  WHERE v."tenantId" = h."tenantId" AND v."globalStatus" = 'PAID' AND v."hidden" = false
  ORDER BY v."isDefault" DESC, v."position" ASC
  LIMIT 1
) AS pick ON true
WHERE o."stageId" = h."id"
  AND h."globalStatus" = 'PAID'
  AND h."hidden" = true;
