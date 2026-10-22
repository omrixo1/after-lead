-- Accueil (dashboard) : agrégations par date d'action sur l'historique.
CREATE INDEX IF NOT EXISTS "OrderStatusHistory_enteredAt_idx" ON "OrderStatusHistory"("enteredAt");
CREATE INDEX IF NOT EXISTS "OrderStatusHistory_toStatus_enteredAt_idx" ON "OrderStatusHistory"("toStatus", "enteredAt");
