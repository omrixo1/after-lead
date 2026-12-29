-- Rewrite WorkTeam.permissions from the old catalogue keys to the new page keys.
-- Additive mapping only: every old grant expands forward so nobody loses access.
-- Runtime also maps on read (expandPermissionKeys). Do not apply until explicitly approved.
-- No schema change.

UPDATE "WorkTeam" AS team
SET permissions = mapped.keys
FROM (
  SELECT
    src.id,
    COALESCE(
      (
        SELECT jsonb_agg(DISTINCT key)
        FROM (
          SELECT unnest(
            CASE old_key
              WHEN 'orders.view' THEN ARRAY['orders.view', 'home.view']
              WHEN 'orders.view_assigned' THEN ARRAY['orders.view_assigned', 'home.view']
              WHEN 'orders.manage' THEN ARRAY[
                'orders.view', 'orders.create', 'orders.edit', 'orders.cancel', 'orders.export',
                'orders.import_leads', 'orders.edit_delivery_fee', 'orders.change_carrier', 'orders.unblock'
              ]
              WHEN 'orders.delete' THEN ARRAY['orders.delete']
              WHEN 'orders.assign' THEN ARRAY['orders.assign']
              WHEN 'orders.settings' THEN ARRAY['settings.workflow']
              WHEN 'confirmation.view' THEN ARRAY['confirmation.view', 'confirmation.points', 'home.view']
              WHEN 'confirmation.view_assigned' THEN ARRAY['confirmation.view_assigned', 'confirmation.points', 'home.view']
              WHEN 'confirmation.act' THEN ARRAY['confirmation.act']
              WHEN 'confirmation.edit_quantity' THEN ARRAY['confirmation.edit_lines']
              WHEN 'confirmation.settings' THEN ARRAY['settings.confirmation']
              WHEN 'supervision.view' THEN ARRAY['confirmation.supervise', 'confirmation.view']
              WHEN 'returns.view' THEN ARRAY['returns.view']
              WHEN 'returns.manage' THEN ARRAY['returns.view', 'returns.manage']
              WHEN 'manifests.view' THEN ARRAY['shipping.view']
              WHEN 'manifests.create' THEN ARRAY['shipping.view', 'shipping.handover']
              WHEN 'manifests.manage' THEN ARRAY['shipping.view', 'shipping.handover', 'shipping.transmit']
              WHEN 'products.view' THEN ARRAY['products.view']
              WHEN 'products.manage' THEN ARRAY['products.view', 'products.edit', 'products.kits', 'products.sellable_alone']
              WHEN 'products.delete' THEN ARRAY['products.delete']
              WHEN 'products.settings' THEN ARRAY['settings.inventory']
              WHEN 'inventory.view' THEN ARRAY['inventory.view', 'warehouse.movements.view']
              WHEN 'inventory.adjust' THEN ARRAY['inventory.view', 'inventory.adjust']
              WHEN 'internal_release.create' THEN ARRAY['internal_release.view', 'internal_release.create']
              WHEN 'internal_release.approve' THEN ARRAY['internal_release.view', 'internal_release.approve']
              WHEN 'internal_release.handover' THEN ARRAY['internal_release.view', 'internal_release.handover']
              WHEN 'wms.view' THEN ARRAY['warehouse.locations.view', 'warehouse.prep.view']
              WHEN 'wms.putaway' THEN ARRAY['warehouse.putaway.view', 'warehouse.reception.view']
              WHEN 'wms.pick' THEN ARRAY['warehouse.prep.view', 'warehouse.prep.pick']
              WHEN 'wms.pack' THEN ARRAY['warehouse.prep.view', 'warehouse.prep.pack']
              WHEN 'wms.pack.manual_confirm' THEN ARRAY['warehouse.prep.manual_confirm']
              WHEN 'wms.labels' THEN ARRAY['warehouse.prep.view', 'shipping.print']
              WHEN 'wms.move' THEN ARRAY['warehouse.movements.view', 'warehouse.movements.move']
              WHEN 'wms.counts' THEN ARRAY['warehouse.counts.view']
              WHEN 'wms.all_warehouses' THEN ARRAY['warehouse.all_warehouses']
              WHEN 'wms.team.view' THEN ARRAY['analytics.warehouse']
              WHEN 'wms.handouts.manage' THEN ARRAY[
                'warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo'
              ]
              WHEN 'wms.layout' THEN ARRAY['warehouse.locations.view', 'warehouse.locations.layout']
              WHEN 'delivery.view' THEN ARRAY['shipping.view', 'settings.shipping']
              WHEN 'delivery.manage' THEN ARRAY[
                'shipping.view', 'shipping.print', 'shipping.scan', 'shipping.transmit',
                'shipping.handover', 'shipping.retry_cancel', 'settings.shipping'
              ]
              WHEN 'users.manage' THEN ARRAY['settings.users']
              WHEN 'settings.manage' THEN ARRAY[
                'settings.company', 'settings.brands', 'settings.workflow', 'settings.confirmation',
                'settings.inventory', 'settings.shipping', 'settings.ai'
              ]
              WHEN 'activity.view' THEN ARRAY['settings.activity']
              WHEN 'analytics.view' THEN ARRAY[
                'analytics.overview', 'analytics.orders', 'analytics.confirmations', 'analytics.agents',
                'analytics.teams', 'analytics.presence', 'analytics.warehouse', 'analytics.preparation',
                'analytics.delivery', 'analytics.products', 'analytics.leads'
              ]
              WHEN 'procurement.view' THEN ARRAY['procurement.view']
              WHEN 'procurement.manage' THEN ARRAY['procurement.view', 'procurement.manage']
              WHEN 'finance.view' THEN ARRAY[
                'finance.overview', 'finance.remittances', 'finance.expenses', 'finance.payables', 'finance.reports'
              ]
              WHEN 'finance.manage' THEN ARRAY[
                'finance.overview', 'finance.remittances', 'finance.expenses', 'finance.payroll',
                'finance.payables', 'finance.reports', 'finance.manage'
              ]
              WHEN 'pos.sell' THEN ARRAY['pos.sell']
              WHEN 'pos.settings' THEN ARRAY['pos.settings']
              WHEN 'pos.price_edit' THEN ARRAY['pos.price_edit']
              WHEN 'pos.discount' THEN ARRAY['pos.discount']
              WHEN 'pos.cancel' THEN ARRAY['pos.cancel']
              ELSE ARRAY[old_key]
            END
          ) AS key
          FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(src.permissions) = 'array' THEN src.permissions ELSE '[]'::jsonb END
          ) AS old_key
          UNION
          SELECT 'home.view'
          WHERE jsonb_typeof(src.permissions) = 'array' AND jsonb_array_length(src.permissions) > 0
          UNION
          SELECT 'calendar.view'
          WHERE jsonb_typeof(src.permissions) = 'array' AND jsonb_array_length(src.permissions) > 0
        ) expanded
      ),
      '[]'::jsonb
    ) AS keys
  FROM "WorkTeam" AS src
) AS mapped
WHERE team.id = mapped.id;
