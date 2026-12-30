# Permissions (step 2)

Status: **enforced**. Catalogue, Équipes screen, runtime mapping, and API/UI gates are live.

Team permissions stay in `WorkTeam.permissions` JSON. Runtime `expandPermissionKeys` maps old keys forward so nobody loses access. The JSON rewrite SQL is parked at `backend/prisma/migrations_pending/20261229150000_work_team_permission_keys/migration.sql` and is **not** applied.

## Enforcement

- Every Nest handler has `@RequirePermission` / `@Permission`, `@Public(reason?)`, or `@OwnerOnly(reason)`.
- `TenantPermissionGuard` fails closed. OWNER bypasses keys. TENANT_ADMIN with no team gets the sub-admin preset. Every member gets `home.view`.
- `@TenantRoles` is ignored once a handler is stamped; team keys decide.
- Merchant nav, tabs, and route gates use the new keys. A hidden page opened by URL shows **Accès refusé** and **Demander l'accès**.
- Landing page is the first sidebar page the member can see.
- Costs and margins are stripped in the API unless `analytics.view_costs`. Accueil CA / marges need `home.view_amounts`.
- CI: `scan-handler-permissions.mjs --fail`, nav coverage test, preset e2e.

## GET /apps/connections

`@RequirePermission('home.view')` so every signed-in member can load store filters. Writes stay on `settings.brands`.

## Preset × key matrix

| Key | confirmation_agent | confirmation_supervisor | packing_lead | picker | shipping_lead | warehouse | accountant | hr | sub_admin |
|---|---|---|---|---|---|---|---|---|---|
| `home.view` | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| `home.view_amounts` |  | yes |  |  |  |  | yes |  | yes |
| `calendar.view` | yes | yes |  |  |  |  |  | yes | yes |
| `calendar.manage` |  | yes |  |  |  |  |  |  | yes |
| `orders.view` |  | yes |  |  | yes |  |  |  | yes |
| `orders.view_assigned` | yes |  |  |  |  |  |  |  | yes |
| `orders.create` |  |  |  |  |  |  |  |  | yes |
| `orders.edit` |  | yes |  |  |  |  |  |  | yes |
| `orders.cancel` |  |  |  |  |  |  |  |  | yes |
| `orders.delete` |  |  |  |  |  |  |  |  | yes |
| `orders.assign` |  | yes |  |  |  |  |  |  | yes |
| `orders.export` |  | yes |  |  |  |  |  |  | yes |
| `orders.import_leads` |  | yes |  |  |  |  |  |  | yes |
| `orders.edit_delivery_fee` |  |  |  |  |  |  |  |  | yes |
| `orders.change_carrier` |  |  |  |  | yes |  |  |  | yes |
| `orders.unblock` |  | yes |  |  |  |  |  |  | yes |
| `confirmation.view` |  | yes |  |  |  |  |  |  | yes |
| `confirmation.view_assigned` | yes |  |  |  |  |  |  |  | yes |
| `confirmation.act` | yes | yes |  |  |  |  |  |  | yes |
| `confirmation.edit_lines` |  | yes |  |  |  |  |  |  | yes |
| `confirmation.supervise` |  | yes |  |  |  |  |  |  | yes |
| `confirmation.points` | yes | yes |  |  |  |  |  |  | yes |
| `warehouse.prep.view` |  |  | yes | yes |  |  |  |  | yes |
| `warehouse.prep.pick` |  |  |  | yes |  |  |  |  | yes |
| `warehouse.prep.pack` |  |  | yes |  |  |  |  |  | yes |
| `warehouse.prep.manual_confirm` |  |  | yes |  |  |  |  |  | yes |
| `warehouse.ready.view` |  |  | yes |  |  |  |  |  | yes |
| `warehouse.ready.plan` |  |  | yes |  |  |  |  |  | yes |
| `warehouse.ready.close` |  |  | yes |  |  |  |  |  | yes |
| `warehouse.ready.undo` |  |  | yes |  |  |  |  |  | yes |
| `warehouse.reception.view` |  |  |  |  |  | yes |  |  | yes |
| `warehouse.putaway.view` |  |  |  |  |  | yes |  |  | yes |
| `warehouse.locations.view` |  |  |  | yes |  | yes |  |  | yes |
| `warehouse.locations.layout` |  |  |  |  |  |  |  |  | yes |
| `warehouse.counts.view` |  |  |  |  |  | yes |  |  | yes |
| `warehouse.movements.view` |  |  |  |  |  | yes |  |  | yes |
| `warehouse.movements.move` |  |  |  |  |  | yes |  |  | yes |
| `warehouse.all_warehouses` |  |  |  |  |  |  |  |  | yes |
| `shipping.view` |  |  | yes |  | yes |  |  |  | yes |
| `shipping.print` |  |  | yes |  | yes |  |  |  | yes |
| `shipping.scan` |  |  |  |  | yes |  |  |  | yes |
| `shipping.transmit` |  |  |  |  | yes |  |  |  | yes |
| `shipping.handover` |  |  |  |  | yes |  |  |  | yes |
| `shipping.retry_cancel` |  |  |  |  | yes |  |  |  | yes |
| `returns.view` |  |  |  |  | yes |  |  |  | yes |
| `returns.manage` |  |  |  |  | yes |  |  |  | yes |
| `products.view` |  |  |  |  |  |  |  |  | yes |
| `products.edit` |  |  |  |  |  |  |  |  | yes |
| `products.delete` |  |  |  |  |  |  |  |  | yes |
| `products.kits` |  |  |  |  |  |  |  |  | yes |
| `products.sellable_alone` |  |  |  |  |  |  |  |  | yes |
| `inventory.view` |  |  |  | yes |  | yes |  |  | yes |
| `inventory.adjust` |  |  |  |  |  | yes |  |  | yes |
| `internal_release.view` |  |  |  |  |  |  |  |  | yes |
| `internal_release.create` |  |  |  |  |  |  |  |  | yes |
| `internal_release.approve` |  |  |  |  |  |  |  |  | yes |
| `internal_release.handover` |  |  |  |  |  |  |  |  | yes |
| `procurement.view` |  |  |  |  |  | yes |  |  | yes |
| `procurement.manage` |  |  |  |  |  |  |  |  | yes |
| `finance.overview` |  |  |  |  |  |  | yes |  | yes |
| `finance.remittances` |  |  |  |  |  |  | yes |  | yes |
| `finance.expenses` |  |  |  |  |  |  | yes |  | yes |
| `finance.payroll` |  |  |  |  |  |  | yes |  |  |
| `finance.payables` |  |  |  |  |  |  | yes |  | yes |
| `finance.reports` |  |  |  |  |  |  | yes |  | yes |
| `finance.manage` |  |  |  |  |  |  | yes |  | yes |
| `hr.view` |  |  |  |  |  |  |  | yes | yes |
| `hr.manage` |  |  |  |  |  |  |  | yes | yes |
| `hr.payroll` |  |  |  |  |  |  |  | yes |  |
| `analytics.overview` |  |  |  |  |  |  | yes |  | yes |
| `analytics.orders` |  |  |  |  |  |  |  |  | yes |
| `analytics.confirmations` |  | yes |  |  |  |  |  |  | yes |
| `analytics.agents` |  | yes |  |  |  |  |  |  | yes |
| `analytics.teams` |  |  |  |  |  |  |  |  | yes |
| `analytics.presence` |  |  |  |  |  |  |  |  | yes |
| `analytics.warehouse` |  |  |  |  |  |  |  |  | yes |
| `analytics.preparation` |  |  |  |  |  |  |  |  | yes |
| `analytics.delivery` |  |  |  |  |  |  |  |  | yes |
| `analytics.products` |  |  |  |  |  |  |  |  | yes |
| `analytics.leads` |  |  |  |  |  |  |  |  | yes |
| `analytics.view_costs` |  |  |  |  |  |  | yes |  | yes |
| `pos.sell` |  |  |  |  |  |  |  |  | yes |
| `pos.settings` |  |  |  |  |  |  |  |  | yes |
| `pos.price_edit` |  |  |  |  |  |  |  |  | yes |
| `pos.discount` |  |  |  |  |  |  |  |  | yes |
| `pos.cancel` |  |  |  |  |  |  |  |  | yes |
| `ai.use` |  |  |  |  |  |  |  |  | yes |
| `settings.company` |  |  |  |  |  |  |  |  | yes |
| `settings.brands` |  |  |  |  |  |  |  |  | yes |
| `settings.brands_delete` |  |  |  |  |  |  |  |  |  |
| `settings.users` |  |  |  |  |  |  |  |  |  |
| `settings.workflow` |  |  |  |  |  |  |  |  | yes |
| `settings.confirmation` |  |  |  |  |  |  |  |  | yes |
| `settings.inventory` |  |  |  |  |  |  |  |  | yes |
| `settings.shipping` |  |  |  |  |  |  |  |  | yes |
| `settings.ai` |  |  |  |  |  |  |  |  | yes |
| `settings.activity` |  |  |  |  |  |  |  |  | yes |

## Old → new mapping

See `OLD_TO_NEW_PERMISSIONS` in `packages/shared/src/team-permissions.ts`. Empty teams are unchanged. Non-empty teams also receive `home.view` and `calendar.view`.
