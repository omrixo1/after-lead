-- Nouveaux motifs disqualification COD (remplace les slugs historiques).
UPDATE "AppSettings"
SET "codDisqualificationReasonSlugs" = '["contre_indication","commande_test","client_annule_commande","produit_hors_stock","client_non_serieux","client_change_davis","produit_non_conforme","tentatives_appel_max"]'::jsonb
WHERE id = 'default';
