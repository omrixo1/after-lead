-- Additive: per-language display overrides for order stages ({ fr?, en?, ar? }).
ALTER TABLE "OrderStage" ADD COLUMN IF NOT EXISTS "nameI18n" JSONB NOT NULL DEFAULT '{}';
