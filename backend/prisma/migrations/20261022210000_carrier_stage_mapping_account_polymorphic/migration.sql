-- CarrierStageMapping.accountId peut désormais référencer un FulfillmentAccount
-- (Shipper…) ou un CarrierAccount (Intigo…) : on retire la FK mono-table.
-- L'appartenance au tenant est vérifiée côté service avant chaque écriture.
ALTER TABLE "CarrierStageMapping" DROP CONSTRAINT IF EXISTS "CarrierStageMapping_accountId_fkey";
