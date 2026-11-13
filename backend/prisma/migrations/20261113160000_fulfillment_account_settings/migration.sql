-- Shipper (fulfillment account) settings: service mode, who confirms, when to send,
-- auto_fulfill, store name. Additive only: new enums, new columns with defaults, index, FK.

-- CreateEnum
CREATE TYPE "FulfillmentServiceMode" AS ENUM ('FULFILLMENT', 'DELIVERY_ONLY');

-- CreateEnum
CREATE TYPE "FulfillmentConfirmationBy" AS ENUM ('AFTER_LEAD', 'PROVIDER');

-- CreateEnum
CREATE TYPE "FulfillmentSendTrigger" AS ENUM ('ON_CONFIRMATION', 'MANUAL', 'ON_STAGE');

-- AlterTable
ALTER TABLE "FulfillmentAccount" ADD COLUMN     "autoFulfill" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "confirmationBy" "FulfillmentConfirmationBy" NOT NULL DEFAULT 'AFTER_LEAD',
ADD COLUMN     "sendStageId" TEXT,
ADD COLUMN     "sendTrigger" "FulfillmentSendTrigger" NOT NULL DEFAULT 'ON_CONFIRMATION',
ADD COLUMN     "serviceMode" "FulfillmentServiceMode" NOT NULL DEFAULT 'FULFILLMENT',
ADD COLUMN     "storeName" TEXT;

-- Existing accounts keep their behaviour: autoSend = false meant "send manually".
UPDATE "FulfillmentAccount" SET "sendTrigger" = 'MANUAL' WHERE "autoSend" = false;

-- CreateIndex
CREATE INDEX "FulfillmentAccount_sendStageId_idx" ON "FulfillmentAccount"("sendStageId");

-- AddForeignKey
ALTER TABLE "FulfillmentAccount" ADD CONSTRAINT "FulfillmentAccount_sendStageId_fkey" FOREIGN KEY ("sendStageId") REFERENCES "OrderStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
