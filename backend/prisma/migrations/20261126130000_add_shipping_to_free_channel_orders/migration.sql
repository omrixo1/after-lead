-- Additive: setting « Ajouter les frais de livraison aux commandes en livraison gratuite » (default OFF).
ALTER TABLE "TenantInventorySettings" ADD COLUMN "addShippingToFreeChannelOrders" BOOLEAN NOT NULL DEFAULT false;
