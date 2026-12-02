-- Agent rewards: one calculation method (AMOUNT | QUANTITY), level tables, per-order audit breakdown.

CREATE TYPE "UpsellPointsMethod" AS ENUM ('AMOUNT', 'QUANTITY');

ALTER TABLE "UpsellPointsRuleSet"
  ADD COLUMN "method" "UpsellPointsMethod" NOT NULL DEFAULT 'AMOUNT',
  ADD COLUMN "quantityLevelPoints" JSONB NOT NULL DEFAULT '[{"units":1,"points":0},{"units":2,"points":5},{"units":3,"points":10}]'::jsonb,
  ADD COLUMN "quantityProductOverrides" JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "Order"
  ADD COLUMN "upsellPointsBreakdown" JSONB;
