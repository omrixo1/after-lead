-- New AppSettings rows: no logistic model selected until the tenant configures.
ALTER TABLE "AppSettings" ALTER COLUMN "fulfillmentActiveModes" SET DEFAULT '[]'::jsonb;
