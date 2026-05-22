-- Add marketing/payment fields extracted from order payload for segmentation/analytics.
ALTER TABLE "UniversalOrder"
  ADD COLUMN IF NOT EXISTS "utmSource" TEXT,
  ADD COLUMN IF NOT EXISTS "utmMedium" TEXT,
  ADD COLUMN IF NOT EXISTS "utmCampaign" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT,
  ADD COLUMN IF NOT EXISTS "isCod" BOOLEAN NOT NULL DEFAULT false;

WITH extracted AS (
  SELECT
    uo.id,
    (
      SELECT elem->>'value'
      FROM jsonb_array_elements(COALESCE(uo."rawPayload"->'note_attributes', '[]'::jsonb)) AS elem
      WHERE lower(COALESCE(elem->>'name', '')) = 'utm_source'
      LIMIT 1
    ) AS utm_source,
    (
      SELECT elem->>'value'
      FROM jsonb_array_elements(COALESCE(uo."rawPayload"->'note_attributes', '[]'::jsonb)) AS elem
      WHERE lower(COALESCE(elem->>'name', '')) = 'utm_medium'
      LIMIT 1
    ) AS utm_medium,
    (
      SELECT elem->>'value'
      FROM jsonb_array_elements(COALESCE(uo."rawPayload"->'note_attributes', '[]'::jsonb)) AS elem
      WHERE lower(COALESCE(elem->>'name', '')) = 'utm_campaign'
      LIMIT 1
    ) AS utm_campaign,
    (
      SELECT gateway
      FROM jsonb_array_elements_text(COALESCE(uo."rawPayload"->'payment_gateway_names', '[]'::jsonb)) AS gateway
      LIMIT 1
    ) AS payment_method
  FROM "UniversalOrder" uo
)
UPDATE "UniversalOrder" uo
SET
  "utmSource" = extracted.utm_source,
  "utmMedium" = extracted.utm_medium,
  "utmCampaign" = extracted.utm_campaign,
  "paymentMethod" = extracted.payment_method,
  "isCod" = COALESCE(extracted.payment_method, '') ILIKE '%cod%'
FROM extracted
WHERE extracted.id = uo.id;
