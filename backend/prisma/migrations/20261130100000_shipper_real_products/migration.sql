-- Shipper delivery-only sends the real products (linked by SKU or by hand). Additive only.
ALTER TABLE "FulfillmentAccount" ADD COLUMN "genericParcel" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FulfillmentProductMapping" ADD COLUMN "manualLink" BOOLEAN NOT NULL DEFAULT false;
