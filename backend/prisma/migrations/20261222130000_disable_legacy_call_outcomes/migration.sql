-- Mark four call outcomes disabled by default in TenantConfirmationSettings.callOutcomeRules.
-- JSON only: no schema change. Idempotent. Does not overwrite an explicit enabled:true
-- (a tenant that already re-enabled the outcome in Réglages).
-- Runtime also treats a missing `enabled` as disabled for these four codes, so the
-- picker/API work before this SQL is applied.

-- v2 envelope: { "v": 2, "rules": [ ... ], "relancePlan": { ... } }
UPDATE "TenantConfirmationSettings" AS s
SET "callOutcomeRules" = jsonb_set(
  s."callOutcomeRules",
  '{rules}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN elem->>'outcome' IN (
            'rejected',
            'out_of_zone',
            'product_unavailable',
            'delivery_refuse'
          )
          AND (elem->'enabled') IS NULL
            THEN jsonb_set(elem, '{enabled}', 'false'::jsonb, true)
          ELSE elem
        END
        ORDER BY ordinality
      )
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(s."callOutcomeRules"->'rules') = 'array'
            THEN s."callOutcomeRules"->'rules'
          ELSE '[]'::jsonb
        END
      ) WITH ORDINALITY AS t(elem, ordinality)
    ),
    '[]'::jsonb
  )
)
WHERE jsonb_typeof(s."callOutcomeRules") = 'object'
  AND jsonb_typeof(s."callOutcomeRules"->'rules') = 'array';

-- Legacy array of rule objects
UPDATE "TenantConfirmationSettings" AS s
SET "callOutcomeRules" = COALESCE(
  (
    SELECT jsonb_agg(
      CASE
        WHEN elem->>'outcome' IN (
          'rejected',
          'out_of_zone',
          'product_unavailable',
          'delivery_refuse'
        )
        AND (elem->'enabled') IS NULL
          THEN jsonb_set(elem, '{enabled}', 'false'::jsonb, true)
        ELSE elem
      END
      ORDER BY ordinality
    )
    FROM jsonb_array_elements(
      CASE
        WHEN jsonb_typeof(s."callOutcomeRules") = 'array'
          THEN s."callOutcomeRules"
        ELSE '[]'::jsonb
      END
    ) WITH ORDINALITY AS t(elem, ordinality)
  ),
  '[]'::jsonb
)
WHERE CASE
  WHEN jsonb_typeof(s."callOutcomeRules") = 'array'
    THEN jsonb_array_length(s."callOutcomeRules") > 0
  ELSE false
END;
