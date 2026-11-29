-- Delivery address details: optional localité, repère (landmark), code postal,
-- and the address exactly as typed by the customer in the store (Shopify / WooCommerce).
-- Additive only: four nullable columns, no default, no backfill; existing rows are unchanged.
ALTER TABLE "Order" ADD COLUMN "shippingLocality" TEXT;
ALTER TABLE "Order" ADD COLUMN "shippingLandmark" TEXT;
ALTER TABLE "Order" ADD COLUMN "shippingZip" TEXT;
ALTER TABLE "Order" ADD COLUMN "customerAddressRaw" TEXT;
