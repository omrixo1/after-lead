-- Étape 5 : TeamStageAccess devient la source unique d’accès aux étapes.
-- Conversion de l’ancien modèle (OrderStageTeam + OrderStage.allTeams) :
-- une équipe voyait une étape si la liaison OrderStageTeam existait ou si
-- l’étape était « toutes équipes ». On convertit en canView/canManage = true,
-- puis on restreint uniquement les équipes qui ne voient pas toutes les étapes.

INSERT INTO "TeamStageAccess" ("id", "teamId", "stageId", "canView", "canManage")
SELECT
  'tsa_' || md5(t."id" || ':' || s."id"),
  t."id",
  s."id",
  true,
  true
FROM "WorkTeam" t
JOIN "OrderStage" s ON s."tenantId" = t."tenantId"
WHERE s."allTeams" = true
   OR EXISTS (
     SELECT 1 FROM "OrderStageTeam" ost
     WHERE ost."stageId" = s."id" AND ost."teamId" = t."id"
   )
ON CONFLICT ("teamId", "stageId") DO UPDATE
  SET "canView" = true, "canManage" = true;

-- Restreindre les équipes auxquelles il manque au moins une étape du tenant.
UPDATE "WorkTeam" t
SET "restrictStages" = true
WHERE EXISTS (SELECT 1 FROM "OrderStage" s WHERE s."tenantId" = t."tenantId")
  AND EXISTS (
    SELECT 1 FROM "OrderStage" s
    WHERE s."tenantId" = t."tenantId"
      AND NOT EXISTS (
        SELECT 1 FROM "TeamStageAccess" a
        WHERE a."teamId" = t."id" AND a."stageId" = s."id" AND a."canView" = true
      )
  );

DROP TABLE IF EXISTS "OrderStageTeam";
ALTER TABLE "OrderStage" DROP COLUMN IF EXISTS "allTeams";
