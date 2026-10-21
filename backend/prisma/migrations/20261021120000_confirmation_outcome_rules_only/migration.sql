-- « Résultats d'appel » devient la seule source de vérité pour les relances :
-- recopier les anciens réglages globaux (tentatives, actions au plafond,
-- délais) dans les lignes de résultats, puis supprimer les colonnes.
-- Les tenants sans règles enregistrées reçoivent les règles par défaut
-- construites depuis leurs anciennes valeurs ; les règles déjà enregistrées
-- portent déjà ces valeurs par ligne et sont conservées telles quelles.
UPDATE "TenantConfirmationSettings" AS s
SET "callOutcomeRules" = jsonb_build_array(
  jsonb_build_object(
    'outcome', 'confirmed', 'label', 'Confirmée',
    'targetStageId', NULL, 'targetStatus', 'CONFIRMED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'cancelled', 'label', 'Annulée',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', true
  ),
  jsonb_build_object(
    'outcome', 'busy', 'label', 'Occupé',
    'targetStageId', NULL, 'targetStatus', 'POSTPONED',
    'retryable', true, 'maxAttempts', s."maxAttempts", 'delayMinutes', s."delayBusyMin",
    'failureStageId', NULL,
    'failureStatus', CASE WHEN s."maxAttemptsAction" = 'cancel' THEN 'CANCELLED' ELSE 'UNREACHABLE' END,
    'countsAsNoContact', true, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'no_answer', 'label', 'Ne répond pas',
    'targetStageId', NULL, 'targetStatus', 'POSTPONED',
    'retryable', true, 'maxAttempts', s."maxAttempts", 'delayMinutes', s."delayNoAnswerMin",
    'failureStageId', NULL,
    'failureStatus', CASE WHEN s."maxAttemptsAction" = 'cancel' THEN 'CANCELLED' ELSE 'UNREACHABLE' END,
    'countsAsNoContact', true, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'phone_off', 'label', 'Tél. éteint',
    'targetStageId', NULL, 'targetStatus', 'POSTPONED',
    'retryable', true, 'maxAttempts', s."maxAttempts", 'delayMinutes', s."delayPhoneOffMin",
    'failureStageId', NULL,
    'failureStatus', CASE WHEN s."maxAttemptsAction" = 'cancel' THEN 'CANCELLED' ELSE 'UNREACHABLE' END,
    'countsAsNoContact', true, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'rejected', 'label', 'Appel rejeté',
    'targetStageId', NULL, 'targetStatus', 'POSTPONED',
    'retryable', true, 'maxAttempts', s."maxAttempts", 'delayMinutes', s."delayNoAnswerMin",
    'failureStageId', NULL,
    'failureStatus', CASE WHEN s."maxAttemptsAction" = 'cancel' THEN 'CANCELLED' ELSE 'UNREACHABLE' END,
    'countsAsNoContact', true, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'fake_number', 'label', 'Faux numéro',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'recall', 'label', 'Rappeler (demandé par le client)',
    'targetStageId', NULL, 'targetStatus', 'POSTPONED',
    'retryable', true, 'maxAttempts', s."maxRecalls", 'delayMinutes', 60,
    'failureStageId', NULL,
    'failureStatus', CASE WHEN s."maxRecallsAction" = 'cancel' THEN 'CANCELLED' ELSE 'POSTPONED' END,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'hesitant', 'label', 'Hésitant',
    'targetStageId', NULL, 'targetStatus', 'POSTPONED',
    'retryable', true, 'maxAttempts', s."maxRecalls", 'delayMinutes', s."delayHesitantMin",
    'failureStageId', NULL,
    'failureStatus', CASE WHEN s."maxRecallsAction" = 'cancel' THEN 'CANCELLED' ELSE 'POSTPONED' END,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'do_not_call', 'label', 'Ne pas appeler',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'duplicate', 'label', 'Doublon',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'out_of_zone', 'label', 'Hors zone',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'product_unavailable', 'label', 'Rupture de stock',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  ),
  jsonb_build_object(
    'outcome', 'price_refuse', 'label', 'Refus prix',
    'targetStageId', NULL, 'targetStatus', 'CANCELLED',
    'retryable', false, 'maxAttempts', 5, 'delayMinutes', 60,
    'failureStageId', NULL, 'failureStatus', NULL,
    'countsAsNoContact', false, 'requiresReason', false
  )
)
WHERE s."callOutcomeRules" IS NULL
   OR jsonb_typeof(s."callOutcomeRules") <> 'array'
   OR jsonb_array_length(s."callOutcomeRules") = 0;

ALTER TABLE "TenantConfirmationSettings"
  DROP COLUMN "maxAttempts",
  DROP COLUMN "maxAttemptsAction",
  DROP COLUMN "maxRecalls",
  DROP COLUMN "maxRecallsAction",
  DROP COLUMN "delayNoAnswerMin",
  DROP COLUMN "delayBusyMin",
  DROP COLUMN "delayHesitantMin",
  DROP COLUMN "delayPhoneOffMin";
