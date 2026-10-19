ALTER TABLE "OrderStatusHistory" ADD COLUMN "enteredAt" TIMESTAMP(3);
ALTER TABLE "OrderStatusHistory" ADD COLUMN "exitedAt" TIMESTAMP(3);

UPDATE "OrderStatusHistory" SET "enteredAt" = "createdAt" WHERE "enteredAt" IS NULL;

UPDATE "OrderStatusHistory" h
SET "exitedAt" = nxt.entered_at
FROM (
  SELECT id, LEAD("enteredAt") OVER (PARTITION BY "orderId" ORDER BY "createdAt", id) AS entered_at
  FROM "OrderStatusHistory"
) nxt
WHERE h.id = nxt.id AND nxt.entered_at IS NOT NULL AND h."exitedAt" IS NULL;

ALTER TABLE "OrderStatusHistory" ALTER COLUMN "enteredAt" SET NOT NULL;
ALTER TABLE "OrderStatusHistory" ALTER COLUMN "enteredAt" SET DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "OrderStatusHistory_orderId_exitedAt_idx" ON "OrderStatusHistory"("orderId", "exitedAt");
