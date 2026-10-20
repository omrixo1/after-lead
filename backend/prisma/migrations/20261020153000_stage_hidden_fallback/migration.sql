-- Modèle marchand : la liste ne montre que les étapes du marchand.
-- Chaque statut global garde une étape interne « repli système » (hidden),
-- jamais affichée, pour que les transitions système aient toujours une cible.
ALTER TABLE "OrderStage" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;

-- Les étapes semées d’origine, non renommées, hors du jeu marchand par défaut
-- (12 statuts) deviennent le repli caché de leur statut.
UPDATE "OrderStage" SET "hidden" = true
WHERE "isDefault" = true AND "hidden" = false AND (
  ("globalStatus" = 'AT_FULFILLMENT' AND name = 'Envoyée au fulfillment') OR
  ("globalStatus" = 'UNREACHABLE' AND name = 'Injoignable') OR
  ("globalStatus" = 'ON_HOLD' AND name = 'En pause') OR
  ("globalStatus" = 'AWAITING_PAYMENT' AND name = 'Attente paiement') OR
  ("globalStatus" = 'PARTIALLY_DELIVERED' AND name = 'Partiellement livrée') OR
  ("globalStatus" = 'LOST' AND name = 'Perdue') OR
  ("globalStatus" = 'REFUNDED' AND name = 'Remboursée') OR
  ("globalStatus" = 'STORE_PICKUP' AND name = 'Retrait sur place') OR
  ("globalStatus" = 'RETURN_IN_TRANSIT' AND name = 'Retour en cours') OR
  ("globalStatus" = 'RETURN_REQUESTED' AND name = 'Retour demandé') OR
  ("globalStatus" = 'EXCHANGE_REQUESTED' AND name = 'Échange demandé') OR
  ("globalStatus" = 'RETURN_QC' AND name = 'Contrôle retour')
);

-- Un repli caché pour chaque (tenant, statut) qui n’en a pas encore.
INSERT INTO "OrderStage" ("id", "tenantId", "name", "description", "color", "globalStatus", "position", "enabled", "isDefault", "allTeams", "hidden", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, t."id", v.name, '', v.color, v.status::"OrderStatus", 9000 + v.idx * 10, true, false, true, true, now(), now()
FROM "Tenant" t
CROSS JOIN (VALUES
  ('PENDING', 'En attente', '#d97706', 1),
  ('POSTPONED', 'Reportée', '#ea580c', 2),
  ('CONFIRMED', 'Confirmée', '#2563eb', 3),
  ('AT_FULFILLMENT', 'Envoyée au fulfillment', '#0284c7', 4),
  ('AWAITING_STOCK', 'Attente stock', '#7c3aed', 5),
  ('PACKING', 'En préparation', '#4f46e5', 6),
  ('READY_TO_SHIP', 'Prêt à expédier', '#4f46e5', 7),
  ('SHIPPED', 'Expédiée', '#0284c7', 8),
  ('OUT_FOR_DELIVERY', 'En livraison', '#0891b2', 9),
  ('DELIVERY_FAILED', 'Échec livraison', '#dc2626', 10),
  ('DELIVERED', 'Livrée', '#16a34a', 11),
  ('PAID', 'Payée', '#059669', 12),
  ('RETURN_IN_TRANSIT', 'Retour en cours', '#e11d48', 13),
  ('RETURNED', 'Retournée', '#78716c', 14),
  ('CANCELLED', 'Annulée', '#dc2626', 15),
  ('UNREACHABLE', 'Injoignable', '#78716c', 16),
  ('ON_HOLD', 'En pause', '#a16207', 17),
  ('AWAITING_PAYMENT', 'Attente paiement', '#b45309', 18),
  ('PARTIALLY_DELIVERED', 'Partiellement livrée', '#65a30d', 19),
  ('LOST', 'Perdue', '#44403c', 20),
  ('REFUNDED', 'Remboursée', '#0f766e', 21),
  ('STORE_PICKUP', 'Retrait sur place', '#0d9488', 22),
  ('RETURN_REQUESTED', 'Retour demandé', '#e11d48', 23),
  ('EXCHANGE_REQUESTED', 'Échange demandé', '#c026d3', 24),
  ('RETURN_QC', 'Contrôle retour', '#9f1239', 25)
) AS v(status, name, color, idx)
WHERE NOT EXISTS (
  SELECT 1 FROM "OrderStage" s
  WHERE s."tenantId" = t."id" AND s."globalStatus" = v.status::"OrderStatus" AND s."hidden" = true
);
