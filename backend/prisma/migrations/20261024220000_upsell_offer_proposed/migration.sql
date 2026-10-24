-- Tracking « Proposer une offre » (Analytics Confirmations — upsell).
ALTER TABLE "Order" ADD COLUMN "upsellOfferProposedAt" TIMESTAMP(3);
