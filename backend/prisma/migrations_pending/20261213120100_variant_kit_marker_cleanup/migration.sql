-- Migration B — remove temporary al:kit:* marker barcodes (run AFTER A is applied
-- and the app has been reading Variant.kitSource / kitPendingShopify / kitIgnoredAt).
-- PENDING REVIEW — do not apply from local. Separate OK required.

DELETE FROM "VariantBarcode" WHERE value LIKE 'al:kit:%';
