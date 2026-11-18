-- Backfill #M{n} for older manual orders that never received a sequential number.
-- Additive only: fills empty externalNumber; never overwrites an existing value.
-- Then bumps TenantInventorySettings.manualOrderSeq to at least the highest #M used.

WITH targets AS (
  SELECT
    o.id,
    o."tenantId",
    row_number() OVER (
      PARTITION BY o."tenantId"
      ORDER BY o."createdAt" ASC, o.id ASC
    ) AS rn
  FROM "Order" o
  WHERE o.source = 'manual'
    AND (o."externalNumber" IS NULL OR btrim(o."externalNumber") = '')
),
max_existing AS (
  SELECT
    t.id AS "tenantId",
    COALESCE(
      MAX(
        CASE
          WHEN o."externalNumber" ~ '^#M[0-9]+$'
            THEN (regexp_replace(o."externalNumber", '^#M', ''))::int
          ELSE NULL
        END
      ),
      0
    ) AS max_seq
  FROM "Tenant" t
  LEFT JOIN "Order" o
    ON o."tenantId" = t.id
   AND o.source = 'manual'
  GROUP BY t.id
),
numbered AS (
  SELECT
    tg.id,
    tg."tenantId",
    me.max_seq + tg.rn AS seq
  FROM targets tg
  INNER JOIN max_existing me ON me."tenantId" = tg."tenantId"
)
UPDATE "Order" o
SET "externalNumber" = '#M' || n.seq::text
FROM numbered n
WHERE o.id = n.id;

UPDATE "TenantInventorySettings" s
SET "manualOrderSeq" = GREATEST(
  s."manualOrderSeq",
  COALESCE(
    (
      SELECT MAX((regexp_replace(o."externalNumber", '^#M', ''))::int)
      FROM "Order" o
      WHERE o."tenantId" = s."tenantId"
        AND o.source = 'manual'
        AND o."externalNumber" ~ '^#M[0-9]+$'
    ),
    0
  )
);
