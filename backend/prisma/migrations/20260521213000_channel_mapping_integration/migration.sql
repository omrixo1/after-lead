-- Link catalog mappings to the connected shop/channel integration that created or refreshed them.
ALTER TABLE "ChannelProductMapping" ADD COLUMN "channelIntegrationId" TEXT;

CREATE INDEX "ChannelProductMapping_channelIntegrationId_idx" ON "ChannelProductMapping"("channelIntegrationId");

ALTER TABLE "ChannelProductMapping"
  ADD CONSTRAINT "ChannelProductMapping_channelIntegrationId_fkey"
  FOREIGN KEY ("channelIntegrationId") REFERENCES "ChannelIntegration"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
