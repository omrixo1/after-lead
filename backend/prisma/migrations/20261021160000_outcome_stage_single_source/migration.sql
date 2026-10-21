-- Source unique des étapes après appel : Réglages → Confirmation →
-- Résultats d’appel (« Étape cible », TenantConfirmationSettings.callOutcomeRules).
--
-- 1) Les valeurs de l’ancienne carte Workflow → Étapes → Issues d’appel
--    (table ConfirmationOutcomeStage) sont recopiées dans la ligne de
--    résultat correspondante, UNIQUEMENT si cette ligne est encore au
--    défaut (« Étape actuelle » = targetStageId null). Une ligne déjà
--    personnalisée dans Confirmation n’est jamais écrasée.
--    Les issues sans ligne correspondante (ex. « unreachable », qui est
--    un statut d’échec et non un résultat d’appel) n’ont nulle part où
--    aller : elles disparaissent avec la table.
-- 2) L’ancienne table est supprimée.

DO $$
DECLARE
  defaults jsonb := '[{"outcome":"confirmed","label":"Confirmée","targetStageId":null,"targetStatus":"CONFIRMED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false},{"outcome":"cancelled","label":"Annulée","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":true},{"outcome":"busy","label":"Occupé","targetStageId":null,"targetStatus":"POSTPONED","retryable":true,"maxAttempts":5,"delayMinutes":30,"failureStageId":null,"failureStatus":"UNREACHABLE","countsAsNoContact":true,"requiresReason":false},{"outcome":"no_answer","label":"Ne répond pas","targetStageId":null,"targetStatus":"POSTPONED","retryable":true,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":"UNREACHABLE","countsAsNoContact":true,"requiresReason":false},{"outcome":"phone_off","label":"Tél. éteint","targetStageId":null,"targetStatus":"POSTPONED","retryable":true,"maxAttempts":5,"delayMinutes":180,"failureStageId":null,"failureStatus":"UNREACHABLE","countsAsNoContact":true,"requiresReason":false},{"outcome":"rejected","label":"Appel rejeté","targetStageId":null,"targetStatus":"POSTPONED","retryable":true,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":"UNREACHABLE","countsAsNoContact":true,"requiresReason":false},{"outcome":"fake_number","label":"Faux numéro","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false},{"outcome":"recall","label":"Rappeler (demandé par le client)","targetStageId":null,"targetStatus":"POSTPONED","retryable":true,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":"POSTPONED","countsAsNoContact":false,"requiresReason":false},{"outcome":"hesitant","label":"Hésitant","targetStageId":null,"targetStatus":"POSTPONED","retryable":true,"maxAttempts":5,"delayMinutes":120,"failureStageId":null,"failureStatus":"POSTPONED","countsAsNoContact":false,"requiresReason":false},{"outcome":"do_not_call","label":"Ne pas appeler","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false},{"outcome":"duplicate","label":"Doublon","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false},{"outcome":"out_of_zone","label":"Hors zone","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false},{"outcome":"product_unavailable","label":"Rupture de stock","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false},{"outcome":"price_refuse","label":"Refus prix","targetStageId":null,"targetStatus":"CANCELLED","retryable":false,"maxAttempts":5,"delayMinutes":60,"failureStageId":null,"failureStatus":null,"countsAsNoContact":false,"requiresReason":false}]'::jsonb;
  r record;
  rules jsonb;
  idx int;
  i int;
  def_rule jsonb;
  stage_status text;
BEGIN
  FOR r IN
    SELECT "tenantId", outcome, "stageId" FROM "ConfirmationOutcomeStage"
  LOOP
    -- Issue sans ligne de résultat correspondante : rien à migrer.
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(defaults) e WHERE e ->> 'outcome' = r.outcome
    ) THEN
      CONTINUE;
    END IF;
    SELECT "globalStatus"::text INTO stage_status FROM "OrderStage" WHERE id = r."stageId";
    IF stage_status IS NULL THEN
      CONTINUE;
    END IF;

    -- Réglages absents : les créer avec les défauts du registre.
    INSERT INTO "TenantConfirmationSettings" ("tenantId", "callOutcomeRules", "updatedAt")
    VALUES (r."tenantId", defaults, now())
    ON CONFLICT ("tenantId") DO NOTHING;

    SELECT "callOutcomeRules" INTO rules
    FROM "TenantConfirmationSettings" WHERE "tenantId" = r."tenantId";
    IF rules IS NULL OR jsonb_typeof(rules) <> 'array' OR jsonb_array_length(rules) = 0 THEN
      rules := defaults;
    END IF;

    idx := NULL;
    FOR i IN 0 .. jsonb_array_length(rules) - 1 LOOP
      IF rules -> i ->> 'outcome' = r.outcome THEN
        idx := i;
        EXIT;
      END IF;
    END LOOP;

    IF idx IS NULL THEN
      -- Ligne absente des réglages stockés : ajouter la ligne par défaut
      -- avec l’ancienne étape recopiée.
      SELECT e INTO def_rule FROM jsonb_array_elements(defaults) e
      WHERE e ->> 'outcome' = r.outcome;
      def_rule := jsonb_set(def_rule, '{targetStageId}', to_jsonb(r."stageId"));
      IF def_rule -> 'targetStatus' = 'null'::jsonb THEN
        def_rule := jsonb_set(def_rule, '{targetStatus}', to_jsonb(stage_status));
      END IF;
      rules := rules || jsonb_build_array(def_rule);
    ELSIF rules -> idx -> 'targetStageId' = 'null'::jsonb THEN
      -- Encore au défaut (« Étape actuelle ») : recopier l’ancienne valeur.
      rules := jsonb_set(rules, ARRAY[idx::text, 'targetStageId'], to_jsonb(r."stageId"));
      IF rules -> idx -> 'targetStatus' = 'null'::jsonb THEN
        rules := jsonb_set(rules, ARRAY[idx::text, 'targetStatus'], to_jsonb(stage_status));
      END IF;
    END IF;
    -- Sinon : déjà personnalisée dans Confirmation → ne pas toucher.

    UPDATE "TenantConfirmationSettings"
    SET "callOutcomeRules" = rules
    WHERE "tenantId" = r."tenantId";
  END LOOP;
END $$;

DROP TABLE "ConfirmationOutcomeStage";
