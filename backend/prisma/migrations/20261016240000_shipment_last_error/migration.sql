-- Erreur sync/préparation persistée (badge Confirmées)
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "shipmentLastError" TEXT;
