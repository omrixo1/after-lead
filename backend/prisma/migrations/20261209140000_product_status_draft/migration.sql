-- Additive: Shopify DRAFT products map onto Product.status = DRAFT (was collapsed into ACTIVE).
ALTER TYPE "ProductStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
