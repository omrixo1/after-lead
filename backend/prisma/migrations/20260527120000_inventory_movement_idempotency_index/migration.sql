-- CreateIndex
CREATE INDEX "InventoryMovement_universalOrderId_trigger_movementType_inventoryItemId_idx" ON "InventoryMovement"("universalOrderId", "trigger", "movementType", "inventoryItemId");
