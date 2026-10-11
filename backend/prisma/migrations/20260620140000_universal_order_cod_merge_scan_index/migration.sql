-- COD table merge slim scan: tenant + channel + status IN + firstSeenAt range (financialStatus heap-filter).
-- EXPLAIN (dev, 583-row channel): Index Scan on this index with Index Cond on all four columns
-- when UniversalOrder_tenantId_status_idx is not chosen by the planner.
CREATE INDEX "UniversalOrder_tenantId_channelIntegrationId_status_firstSeenAt_idx" ON "UniversalOrder"("tenantId", "channelIntegrationId", "status", "firstSeenAt");
