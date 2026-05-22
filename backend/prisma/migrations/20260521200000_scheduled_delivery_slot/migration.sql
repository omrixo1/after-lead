-- Add planned internal delivery slot for rescheduled deliveries.
ALTER TABLE "PackPickOrder" ADD COLUMN "scheduledDeliveryAt" TIMESTAMP(3);
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "scheduledDeliveryAt" TIMESTAMP(3);
