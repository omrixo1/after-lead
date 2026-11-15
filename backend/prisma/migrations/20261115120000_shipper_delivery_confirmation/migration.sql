-- Shipper livraison seule + confirmation par marque (boutique).
-- Additive only.

-- UUID produit/variante Shipper « Colis After Lead » pour le mode livraison seule.
ALTER TABLE "FulfillmentAccount" ADD COLUMN "deliveryProductExternalId" TEXT;

-- Qui confirme les commandes de cette marque : After Lead ou le provider (Shipper).
ALTER TABLE "Boutique" ADD COLUMN "confirmationBy" "FulfillmentConfirmationBy" NOT NULL DEFAULT 'AFTER_LEAD';

CREATE INDEX "Boutique_tenantId_confirmationBy_idx" ON "Boutique"("tenantId", "confirmationBy");
