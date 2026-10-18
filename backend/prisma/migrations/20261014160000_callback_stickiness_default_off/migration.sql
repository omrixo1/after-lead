-- Soft preference default OFF (pool libre pour les rappels dus).
ALTER TABLE "TenantConfirmationSettings" ALTER COLUMN "callbackStickiness" SET DEFAULT false;
