-- Vocabulaire FR : « Retours / QC » → « Retours / contrôle qualité ».
-- Données seules : uniquement les zones qui portent encore le nom par défaut (aucun nom personnalisé n'est touché).

UPDATE "WarehouseZone" SET "name" = 'Retours / contrôle qualité'
WHERE "type" = 'RETURNS_QC' AND "name" = 'Retours / QC';
