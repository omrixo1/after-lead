-- FX daily rates cache
CREATE TABLE "FxRateDaily" (
    "id" TEXT NOT NULL,
    "fromCurrency" VARCHAR(8) NOT NULL,
    "toCurrency" VARCHAR(8) NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "rateDate" DATE NOT NULL,
    "source" VARCHAR(64) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FxRateDaily_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FxRateDaily_fromCurrency_toCurrency_rateDate_key" ON "FxRateDaily"("fromCurrency", "toCurrency", "rateDate");
CREATE INDEX "FxRateDaily_fromCurrency_toCurrency_rateDate_idx" ON "FxRateDaily"("fromCurrency", "toCurrency", "rateDate" DESC);

-- UniversalOrder dual currency
ALTER TABLE "UniversalOrder" ADD COLUMN "amountUsd" DOUBLE PRECISION;
ALTER TABLE "UniversalOrder" ADD COLUMN "amountTnd" DOUBLE PRECISION;
ALTER TABLE "UniversalOrder" ADD COLUMN "fxRateUsed" DOUBLE PRECISION;

-- MetaDailyMetric dual currency
ALTER TABLE "MetaDailyMetric" ADD COLUMN "spendUsd" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "MetaDailyMetric" ADD COLUMN "spendTnd" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "MetaDailyMetric" ADD COLUMN "fxRateUsed" DOUBLE PRECISION;

-- Inventory explicit TND tag
ALTER TABLE "InventoryItem" ADD COLUMN "costPriceCurrency" VARCHAR(8) NOT NULL DEFAULT 'TND';

-- Backfill orders: native currency split (rate applied later via app backfill if needed)
UPDATE "UniversalOrder"
SET
  "amountUsd" = CASE WHEN UPPER("currency") = 'USD' THEN "totalPrice" ELSE NULL END,
  "amountTnd" = CASE WHEN UPPER("currency") = 'TND' THEN "totalPrice" ELSE NULL END
WHERE "amountUsd" IS NULL AND "amountTnd" IS NULL;

UPDATE "MetaDailyMetric"
SET
  "spendUsd" = CASE WHEN UPPER("currency") = 'USD' THEN "spend" WHEN UPPER("currency") = 'TND' THEN 0 ELSE "spend" END,
  "spendTnd" = CASE WHEN UPPER("currency") = 'TND' THEN "spend" WHEN UPPER("currency") = 'USD' THEN 0 ELSE "spend" END
WHERE "spendUsd" = 0 AND "spendTnd" = 0 AND "spend" > 0;
