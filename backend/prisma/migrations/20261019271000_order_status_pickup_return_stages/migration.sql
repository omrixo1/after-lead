INSERT INTO "OrderStage" ("id", "tenantId", "name", "description", "color", "globalStatus", "position", "enabled", "isDefault", "allTeams", "createdAt", "updatedAt")
SELECT
  md5(t.id || ':' || s.status),
  t.id,
  s.name,
  '',
  s.color,
  s.status::"OrderStatus",
  s.position,
  true,
  true,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
CROSS JOIN (VALUES
  ('STORE_PICKUP', 'Retrait sur place', '#0d9488', 220),
  ('RETURN_REQUESTED', 'Retour demandé', '#e11d48', 230),
  ('EXCHANGE_REQUESTED', 'Échange demandé', '#c026d3', 240),
  ('RETURN_QC', 'Contrôle retour', '#9f1239', 250)
) AS s(status, name, color, position)
WHERE NOT EXISTS (
  SELECT 1 FROM "OrderStage" existing
  WHERE existing."tenantId" = t.id AND existing."globalStatus" = s.status::"OrderStatus" AND existing."isDefault" = true
);
