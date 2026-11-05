-- Per-status SLA hours for Late (dashboard) and order.sla_breached (overrides lifecycle defaults).
ALTER TABLE "TenantConfirmationSettings"
ADD COLUMN "statusSlaHours" JSONB NOT NULL DEFAULT '{}';
