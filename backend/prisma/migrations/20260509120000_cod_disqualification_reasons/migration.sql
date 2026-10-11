-- Motifs de disqualification (paramètres) + motif enregistré sur la fiche COD
ALTER TABLE "AppSettings" ADD COLUMN "codDisqualificationReasonSlugs" JSONB NOT NULL DEFAULT '["max_attempts","wrong_or_unreachable","client_refused","duplicate_order","delivery_impossible","fraud_suspicion","other"]';

ALTER TABLE "CodOrderConfirmation" ADD COLUMN "disqualifiedReasonSlug" TEXT;
