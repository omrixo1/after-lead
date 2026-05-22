-- AlterTable
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "channelIntegrationId" TEXT;

-- CreateIndex
CREATE INDEX "CodOrderConfirmation_channelIntegrationId_idx" ON "CodOrderConfirmation"("channelIntegrationId");

-- AddForeignKey
ALTER TABLE "CodOrderConfirmation" ADD CONSTRAINT "CodOrderConfirmation_channelIntegrationId_fkey" FOREIGN KEY ("channelIntegrationId") REFERENCES "ChannelIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
