-- Nullable COD fields — disponibilité client (livraison interne).
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "deliveryAvailableFrom" TEXT,
ADD COLUMN "deliveryAvailableTo" TEXT,
ADD COLUMN "deliveryAvailableNote" VARCHAR(500);
