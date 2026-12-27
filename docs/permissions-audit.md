# Permissions audit (step 1)

Status: **audit only**. No behaviour change. Step 2 waits for review.

Generated from the working tree on 2026-12-27 (HEAD `3372fd93` plus uncommitted lead-import files).

## Scope and method

- Every Nest `@Get/@Post/@Patch/@Put/@Delete/@Sse` handler in `backend/src/**/*.controller.ts` (52 controllers, including the uncommitted lead-import controller).
- Merchant routes in `merchant-app/src/router.tsx`, nav in `merchant-nav.ts` / `nav-config.ts`, settings visibility in `settings-nav-access.ts`, plus high-risk in-page actions.
- Admin console routes in `admin-dashboard/src/router.tsx` (platform roles, not tenant membership).
- Hard-coded role tokens: `MembershipRole.AGENT|PREPARATEUR|COURIER` and string literals `'AGENT'` / `'PREPARATEUR'` / `'COURIER'`. Production vs test files counted separately. Each production line is listed with the permission it should become in step 2.
- Brief cited **114 backend + 62 frontend** matches. This scan reports the **actual** line counts below. Differences come from counting production vs tests, comments, role arrays, and uncommitted lead-import.

## Counts

| Surface | Count |
|---|---|
| Backend controllers | 52 |
| Backend HTTP handlers | 772 |
| Handlers with a tenant permission key | 523 |
| Handlers with TenantRoles and no permission key | 85 |
| Handlers with neither permission nor TenantRoles (JWT/tenant or platform) | 83 |
| Public handlers | 33 |
| Backend production lines matching AGENT/PREPARATEUR/COURIER | 135 (brief: 114) |
| Backend test/spec lines matching the same tokens | 126 |
| Merchant production lines matching AGENT/PREPARATEUR/COURIER | 64 (brief: 62) |
| Merchant test lines matching the same tokens | 38 |
| Admin-dashboard lines matching those tokens | 0 |
| packages/* lines matching those tokens | 0 |
| backend/scripts lines matching those tokens | 5 |

## Current enforcement model

Global guards (`app.module.ts`): ApiKey → JWT → Audience → Tenant → Throttler → **TenantPermissionGuard**.

`TenantPermissionGuard`:

- No `@RequirePermission` → **pass** (other guards still apply).
- `OWNER` / `TENANT_ADMIN` → **bypass all permission keys**.
- `PREPARATEUR` → implicit `inventory.view`, `inventory.adjust`, `wms.view/putaway/pick/pack/labels/move/counts` even with no team.
- Else: union of `WorkTeam.permissions` (OR of listed keys).

`TenantRoleGuard` (`@TenantRoles`): membership role must be in the list. Used on most merchant controllers. `COURIER` and `PREPARATEUR` are excluded from many order/confirmation/POS lists, so those roles 403 even if a team later grants a permission.

Frontend: `PermissionGate` mirrors the PREPARATEUR bypass (`wms.*` plus `inventory.view/adjust`). `canManageApps` / `canManageTeam` / `canViewHrPayroll` are **role-only** (`OWNER` or `TENANT_ADMIN`). Nav uses `viewPermission`, `managersOnly`, `hrPayrollOnly`.

Admin dashboard uses `platformRole` (`SUPER_ADMIN` / `PLATFORM_ADMIN`) and `PlatformAdminPermission` (`TENANTS_*`, `USERS_*`, `BILLING_*`, `AUDIT_READ`). It does not use tenant `MembershipRole`.

Scopes that already exist: brand/store (`StoreAccessService`) and warehouse (`WarehouseAccessService` + `wms.all_warehouses`). Team-lead scope (supervisor sees only agents of teams they lead) does **not** exist yet.

## Current permission catalogue

Source of truth: `backend/src/team/permissions.ts`, mirrored in `merchant-app/src/lib/team-permissions.ts`.

| Key | Module |
|---|---|
| `orders.view` | orders |
| `orders.view_assigned` | orders |
| `orders.manage` | orders |
| `orders.delete` | orders |
| `orders.assign` | orders |
| `orders.settings` | orders |
| `confirmation.view` | confirmation |
| `confirmation.view_assigned` | confirmation |
| `confirmation.act` | confirmation |
| `confirmation.edit_quantity` | confirmation |
| `confirmation.settings` | confirmation |
| `supervision.view` | supervision |
| `returns.view` | returns |
| `returns.manage` | returns |
| `manifests.view` | manifests |
| `manifests.create` | manifests |
| `manifests.manage` | manifests |
| `products.view` | products |
| `products.manage` | products |
| `products.delete` | products |
| `products.settings` | products |
| `inventory.view` | inventory |
| `inventory.adjust` | inventory |
| `wms.view` | wms |
| `wms.putaway` | wms |
| `wms.pick` | wms |
| `wms.pack` | wms |
| `wms.pack.manual_confirm` | wms |
| `wms.labels` | wms |
| `wms.move` | wms |
| `wms.counts` | wms |
| `wms.all_warehouses` | wms |
| `wms.team.view` | wms |
| `wms.handouts.manage` | wms |
| `wms.layout` | wms |
| `delivery.view` | delivery |
| `delivery.manage` | delivery |
| `users.manage` | users |
| `settings.manage` | settings |
| `activity.view` | settings |
| `analytics.view` | analytics |
| `procurement.view` | procurement |
| `procurement.manage` | procurement |
| `finance.view` | finance |
| `finance.manage` | finance |
| `pos.sell` | pos |
| `pos.settings` | pos |
| `pos.price_edit` | pos |
| `pos.discount` | pos |
| `pos.cancel` | pos |

Step-2 keys that **do not exist yet**: `orders.cancel`, `orders.edit_delivery_fee`, `orders.change_carrier`, `orders.view_costs`, `orders.free_special`, `leads.import`, `confirmation.supervise`, `confirmation.reassign`, `confirmation.fix_outcome`, `handouts.manage` (today `wms.handouts.manage`), `handouts.work`, `parcels.label`, `shipping.dispatch`, `shipping.manifests`, `shipping.settings`, `integrations.manage`, `inventory.receive`, `inventory.transfer`, `kits.manage`, `hr.view`, `hr.manage`, `payroll.view`, `payroll.manage`, `points.view_team`, `points.settings`, `users.manage_team`, `billing.manage`.

Keys that **already exist** and overlap the brief: `finance.view`, `finance.manage`, `inventory.adjust`, `users.manage`, `wms.handouts.manage`, `pos.*`.

`activity.view` is in the catalogue and in settings nav, but **no** activity controller route uses `@RequirePermission('activity.view')`. `GET /activity` is `TenantRoles(OWNER|TENANT_ADMIN|AGENT)`; the service then limits AGENT to their own rows.

Self-service `/users/me/*` and `/auth/me` have no permission key (expected). Writes that change workspace defaults enforce role in `UsersService`: appearance/modules → OWNER|TENANT_ADMIN; workspace security and transfer ownership → OWNER only.

`GET /apps/connections` and `GET /apps/integrations/connections` have **no** role and **no** permission. The list serializers drop `credentialsEnc` and return public connection metadata (provider, status, shop domain). Connect/disconnect/sync remain OWNER|TENANT_ADMIN.

## Features named in the brief — current check

| Feature | Current backend check | Current UI check | Gap vs step 2 |
|---|---|---|---|
| Handouts open/close | `wms.handouts.manage` + `TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR)`. Worker `GET mine` / detail also allow `wms.pack\|pick\|view`. Open `POST /inventory/wms/handouts` and close `POST …/:id/close` require manage. | `/app/wms/dotations` `PermissionGate(wms.handouts.manage)` | No `handouts.work`. Open/close already keyed, but role list still required. |
| Ready parcels (colis prêts) | Handout/prepack routes: `wms.handouts.manage` OR `wms.pack` / `inventory.view` depending on endpoint. | `/app/wms/colis-prets` any of `wms.handouts.manage`, `wms.pack`, `inventory.view`, `inventory.adjust` | No dedicated ready-parcel key; `handouts.work` / `handouts.manage` should split worker vs manager. |
| À étiqueter | `inventory/wms/etiquetage`: queue `wms.pack\|inventory.adjust\|inventory.view`; print/scan `wms.pack\|inventory.adjust`. Role `WMS_OPS`. PREPARATEUR implicit `inventory.adjust` therefore opens étiquetage. | Parcel-mode nav « À étiqueter » → `/app/wms/preparation` with `wms.pack\|wms.pick\|inventory.view`. | No `parcels.label`. Implicit PREPARATEUR `inventory.adjust` is enough today. |
| Shipping scan / handover | `scan-dispatch`: `delivery.manage\|orders.manage\|wms.pack` (some routes drop `wms.pack`). `POST /scan/resolve`: `TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER)` **no permission key**. | `/app/orders/expedition` any of `manifests.view`, `delivery.manage`, `orders.manage` | No `shipping.dispatch`. Scan resolve is role-only. |
| Lead import | **Uncommitted WIP.** `orders.manage` + `assertManager` (OWNER/TENANT_ADMIN). Roles OWNER/TENANT_ADMIN/AGENT. | Dialog on orders/analytics (uncommitted) | No `leads.import`. Not on HEAD. |
| Free orders | `POST /orders` `orders.manage`; service: `isFree` / `skipConfirmation` only if `actorRole` is OWNER or TENANT_ADMIN. | `CreateOrderDialog`: `canSpecial` = OWNER or TENANT_ADMIN | No `orders.free_special`. Role check in service. |
| Order cancel | Status cancel is `PATCH /orders/:id/status` with `orders.manage\|returns.manage` (same key as any status change). Hard delete is `orders.delete`. | Order actions: `orders.manage` / `canManage`; no separate cancel permission. | No `orders.cancel`. Cancel shares `orders.manage`. |
| Delivery-fee edit | `PATCH /confirmation/order/:id` is `confirmation.act\|orders.manage`; service then calls `assertCanEditCustomerShippingFee`: **AGENT forbidden**. OWNER/TENANT_ADMIN and any other non-AGENT role that reached the route would pass. | `canEditCustomerFee = membershipRole !== 'AGENT'` on Confirmation and Create order. | No `orders.edit_delivery_fee`. The ban is an AGENT string check, not a permission. |
| Carrier change | `PATCH /orders/:id/carrier` `orders.manage\|delivery.manage`. Shipping account CRUD uses `delivery.manage` / `delivery.view`. | Order action `change_carrier` follows `orders.manage`. | No `orders.change_carrier`. |
| Carrier cost / margin visibility | Dashboard/analytics include `deliveryCost`, `costPrice`, margin when the caller has `orders.view` or `analytics.view`. No stripping by role except analytics AGENT-own-scope in services. | Home/analytics KPIs shown with page permission. | No `orders.view_costs`. Costs leak to anyone who can open dashboard/analytics/orders. |
| Integrations (Shopify / Intigo keys) | `apps` + `sales-channels`: most mutations `TenantRoles(OWNER\|TENANT_ADMIN)` and **no permission key**. Some GETs have **no role and no permission** (`GET /apps/connections`, catalog). Intigo settings live under `shipping` with `delivery.view/manage`. | Settings brands/channels: `canSeeSettingsItem` allows admin or `settings.manage`. `canManageApps` is OWNER/TENANT_ADMIN. | No `integrations.manage`. Keys are role-gated, not permission-gated. Step 2: API keys OWNER-only. |
| Kits | Bundle/kit routes under inventory: `products.view\|inventory.view` to list candidates; define/ignore `products.manage` + `TenantRoles(MANAGERS)`. | Settings kits search: `products.view` or `inventory.view`. | No `kits.manage`. |
| Upsell points settings | `GET/POST /confirmation/upsell-points/rules` (+ leaderboard/adjust): `TenantRoles(OWNER\|TENANT_ADMIN)` **no permission key**. Agent `me` / preview: OWNER/TENANT_ADMIN/AGENT. | `canSeeSettingsPoints`: OWNER or TENANT_ADMIN only. | No `points.settings` / `points.view_team`. |
| Calendar | All `/calendar` routes: `TenantRoles` only. Range/events: OWNER/TENANT_ADMIN/AGENT/PREPARATEUR. Holidays: OWNER/TENANT_ADMIN. Update/delete: handler `isAdmin` = OWNER/TENANT_ADMIN. | `/app/calendar` has **no PermissionGate**. | No calendar permission. Step-2 catalogue does not list a calendar key — flag for review. |
| POS | Controller `TenantRoles(OWNER\|TENANT_ADMIN\|AGENT)` + `pos.sell` / `pos.settings` / `pos.price_edit` / `pos.discount` / `pos.cancel`. | `/app/pos` `pos.sell\|pos.settings`; settings `pos.settings`. PREPARATEUR/COURIER blocked by role even with `pos.sell`. | POS already has keys; remaining gap is the AGENT role gate and OWNER/ADMIN bypass. |
| HR employees / leave / payroll | **No Nest HR controller.** UI is mock/local (`hr-mock-access`, `hr-mock-adapter`) behind `HR_MODULE_ENABLED` (on in DEV). | `HrRouteGate`: `canManageApps` (OWNER/TENANT_ADMIN). Payroll nav: `canViewHrPayroll` (same two roles; comment says RH/Paie later). | No `hr.*` / `payroll.*`. Entire HR surface is role-gated and has no API permission. |

## Merchant pages and route gates

| Path | Current UI check |
|---|---|
| `/login, /verifier-email, /signup/complete, /auth/google/callback` | public auth |
| `/s/:token` | public scan landing |
| `/courier/m/:token, /courier/m/:token/o/:orderId` | public courier token pages |
| `/invite/team` | invite token |
| `/no-workspace, /use-admin-portal` | auth, no tenant module permission |
| `/app` | authenticated member; home widgets use orders.view / role |
| `/app/calendar` | none (any logged-in member) |
| `/app/_ui` | internal gallery gate |
| `/app/ai, /app/ai/:conversationId` | AI access config (role OWNER/TENANT_ADMIN for settings; chat TenantRoles ALL without PREPARATEUR) |
| `/app/pos` | PermissionGate `pos.sell` \| `pos.settings` |
| `/app/pos/encaisser, ventes, produits` | parent POS gate |
| `/app/pos/reglages` | PermissionGate `pos.settings` |
| `/app/orders` | PermissionGate `orders.view` \| `supervision.view` |
| `/app/orders/confirmation` | PermissionGate confirmation.view |
| `/app/orders/mes-points` | PermissionGate confirmation.view |
| `/app/orders/supervision` | redirect → /app/orders?tab=supervision |
| `/app/orders/returns` | PermissionGate returns.view |
| `/app/orders/expedition (+ lots, parcels)` | PermissionGate `manifests.view` \| `delivery.manage` \| `orders.manage` |
| `/app/orders/expedier, verification, manifests, lots` | redirects |
| `/app/products` | PermissionGate products.view |
| `/app/products/inventory` | PermissionGate `inventory.view` \| `wms.counts` \| `inventory.adjust` |
| `/app/products/achats (+ fournisseur)` | PermissionGate procurement.view |
| `/app/wms/*` | WmsRouteGuard (wmsEnabled / parcel mode) then per-route PermissionGate |
| `/app/wms/preparation (incl. À étiqueter in parcel mode)` | `inventory.view` \| `inventory.adjust` \| `wms.pick` \| `wms.pack` \| `wms.handouts.manage` |
| `/app/wms/reception` | `inventory.view` \| `inventory.adjust` \| `wms.putaway` \| `procurement.view` |
| `/app/wms/colis-prets` | `wms.handouts.manage` \| `wms.pack` \| `inventory.view` \| `inventory.adjust` |
| `/app/wms/dotations, /app/wms/dotations/:id` | `wms.handouts.manage` |
| `/app/wms/pick/*` | `inventory.view` \| `inventory.adjust` (and parcel redirect) |
| `/app/wms/locations` | `inventory.view` \| `wms.view` |
| `/app/wms/move, putaway/:taskId` | `inventory.view` \| `inventory.adjust` |
| `/app/wms/map, layout, warehouses/:id/layout` | designer flag + `wms.view` / `wms.layout` / inventory |
| `/app/analytics` | `analytics.view` \| `finance.view` \| `wms.team.view` \| `wms.all_warehouses` |
| `/app/finance` | finance.view |
| `/app/hr, employees, leaves, payroll, parametres` | HrRouteGate: HR flag + canManageApps (OWNER/TENANT_ADMIN). Payroll also hrPayrollOnly / canViewHrPayroll |
| `/app/settings` | layout; items filtered by settings-nav-access |
| `/app/settings/compte (+ profil, apparence, notifications, securite)` | any member (settings.account) |
| `/app/settings/entreprise, modules` | admin or settings.manage |
| `/app/settings/marques, canaux, integrations` | admin or settings.manage; API connect uses canManageApps |
| `/app/settings/equipe, users, teams, presence` | PermissionGate users.manage |
| `/app/settings/assistant-ia` | admin or users.manage |
| `/app/settings/workflow (+ transporteurs, creation)` | admin or orders.settings |
| `/app/settings/confirmation (+ horaires, file, resultats, priorisation, points)` | admin or confirmation.settings; points tab also canSeeSettingsPoints (OWNER/TENANT_ADMIN) |
| `/app/settings/inventaire/*` | admin or inventory.view or products.settings |
| `/app/settings/livraison` | admin or delivery.view; write needs delivery.manage |
| `/app/settings/activite` | activity.view or any user; full journal admin-only in isSettingsItemReadOnly |

Nav extras: POS and Settings top links have **no** `viewPermission`. Home has none. HR items are `managersOnly`. Calendar is reached from the shell, not the main daily nav.

### Merchant in-page actions (high-risk)

| Action | Current UI check |
|---|---|
| Create free / skip-confirmation order | `CreateOrderDialog` `canSpecial` = OWNER or TENANT_ADMIN |
| Edit customer delivery fee | Confirmation: hide editor when `membershipRole === AGENT` |
| Cancel / delete order | `order-actions.ts` uses `canManage` (maps role to OWNER vs AGENT for the matrix) + `orders.manage` / `orders.delete` |
| Change carrier on order | `orders.manage` |
| Force prepare / manage apps on orders list | `canManageTeam` / `canManageApps` (OWNER/TENANT_ADMIN) |
| Confirmation queue size / supervisor chrome | hidden when `membershipRole === AGENT` |
| Define packs from confirmation | `canManageApps` |
| Import leads | uncommitted dialog; intended manager-only |
| Handout open | `HandoutOpenDialog` + manage permission on API |
| Users & teams role picker | `SettingsUsersPage` lists AGENT / PREPARATEUR / COURIER as assignable roles |
| Upsell points settings section | OWNER / TENANT_ADMIN |
| HR employee access card | role labels AGENT/PREPARATEUR |

## Admin pages and actions

All authenticated admin routes sit behind `RequireAuth` + platform user. Tenant membership permissions do not apply.

| Path | Current check |
|---|---|
| `/login`, `/invite/accept`, `/auth/google/callback` | public / invite |
| `/` Dashboard | any platform admin (`PlatformRoleGuard`) |
| `/merchants`, `/merchants/:tenantId` | UI: platform user; API tenants `TENANTS_READ` / `TENANTS_MANAGE` |
| `/requests`, `/requests/:requestId` | platform; connection-request APIs under `platform/apps` |
| `/integrations`, `/integrations/:provider` | platform; `SuperAdminOrTenantsManageGuard` on `/platform/apps` |
| `/monitoring` | platform user |
| `/bug-reports`, `/bug-reports/:idOrRef` | platform user |
| `/admins` | `USERS_READ` / `USERS_MANAGE`; SUPER_ADMIN for some writes |
| `/audit` | `AUDIT_READ` |
| `/settings/company` | `PlatformRoles(SUPER_ADMIN, PLATFORM_ADMIN)` |
| `/ai` | mostly `SUPER_ADMIN`; some reads allow `PLATFORM_ADMIN` |

Admin actions (suspend tenant, invite merchant user, manage platform admins, AI keys, billing permissions `BILLING_READ/MANAGE`) stay on the platform catalogue. They are out of the tenant MEMBER permission overhaul except that tenant billing UI, if added later, maps to `billing.manage` OWNER-only.

## Backend routes

Check column is the **decorator-level** gate, plus a handler note when the method body itself inspects role. `OWNER`/`TENANT_ADMIN` still bypass `@RequirePermission`. A route can therefore be callable by an admin who lacks the team key.

Uncommitted: `orders/lead-import.controller.ts` is in the working tree and not on HEAD.

### `backend/src/activity/activity.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/activity/settings/retention` | getRetention | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key ; handler: inline membershipRole check, handler uses MembershipRole for authz |
| PATCH | `/activity/settings/retention` | patchRetention | TenantRoles(OWNER) — no permission key |
| POST | `/activity/verify-chain` | verifyChain | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/activity/export` | export | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/activity` | list | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/activity/:id` | get | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
### `backend/src/ai/ai.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/ai/status` | getStatus | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/ai/access-config` | getAccessConfig | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| PATCH | `/ai/access-config` | updateAccessConfig | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/ai/quota` | getQuota | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/ai/team-usage` | teamUsage | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/ai/conversations` | listConversations | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| POST | `/ai/conversations` | createConversation | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/ai/conversations/:id` | getConversation | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| PATCH | `/ai/conversations/:id` | rename | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| DELETE | `/ai/conversations/:id` | remove | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| PATCH | `/ai/messages/:id/feedback` | feedback | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/ai/mentions` | mentions | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| POST | `/ai/chat` | chat | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key ; handler: inline membershipRole check |
### `backend/src/ai/intents/platform-ai-intents.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/ai/intents` | list | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| GET | `/platform/ai/intents/unmatched` | unmatched | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/ai/intents/:intentId` | patch | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| GET | `/platform/ai/intents/:intentId` | one | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
### `backend/src/ai/platform-ai-errors.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/ai/errors` | list | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
### `backend/src/ai/platform-ai-settings.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/ai/settings` | getSettings | PlatformRoles(SUPER_ADMIN) |
| GET | `/platform/ai/providers` | providers | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/ai/settings` | updateSettings | PlatformRoles(SUPER_ADMIN) |
| POST | `/platform/ai/settings/test` | test | PlatformRoles(SUPER_ADMIN) |
| GET | `/platform/ai/settings/models` | models | PlatformRoles(SUPER_ADMIN) |
| GET | `/platform/ai/tenants` | tenants | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/ai/tenants/:tenantId` | patchTenant | PlatformRoles(SUPER_ADMIN) |
| GET | `/platform/ai/usage` | usage | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| GET | `/platform/ai/quotas` | getQuotas | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/ai/quotas` | patchQuotas | PlatformRoles(SUPER_ADMIN) |
| GET | `/platform/ai/tenants/:tenantId/detail` | tenantDetail | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/ai/tenants/:tenantId/users/:userId` | patchUserQuota | PlatformRoles(SUPER_ADMIN) |
| POST | `/platform/ai/tenants/:tenantId/users/:userId/unblock-today` | unblockToday | PlatformRoles(SUPER_ADMIN) |
| POST | `/platform/ai/tenants/:tenantId/bulk-daily` | bulkDaily | PlatformRoles(SUPER_ADMIN) |
### `backend/src/ai/platform-ai-usage.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/ai-usage` | summary | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
### `backend/src/analytics/analytics.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/analytics/index` | index | RequirePermission(analytics.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/analytics/hub` | hub | RequirePermission(analytics.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/analytics/reports/:reportId` | report | RequirePermission(analytics.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/analytics/reports/:reportId/export` | export | RequirePermission(analytics.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/apps/apps.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/apps/catalog` | catalog | none (JWT + tenant; no permission key) |
| GET | `/apps/catalog/:provider` | catalogOne | none (JWT + tenant; no permission key) |
| GET | `/apps/connections` | listConnections | none (JWT + tenant; no permission key) |
| GET | `/apps/integrations/catalog` | integrationsCatalog | none (JWT + tenant; no permission key) |
| GET | `/apps/integrations/connections` | integrationsConnections | none (JWT + tenant; no permission key) |
| GET | `/apps/connections/:id/usage` | connectionUsage | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/apps/connections/:id/health` | connectionHealth | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/apps/connections/:id/webhooks/migrate` | migrateWebhooks | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/apps/connections/:id/webhooks/reregister` | reregisterWebhooks | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/apps/connections/:id/test` | testConnection | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/apps/:provider/connect` | connect | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/apps/connections/:id/sync` | syncNow | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/apps/connections/:id/reauthorize` | reauthorize | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| DELETE | `/apps/connections/:id` | disconnect | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/apps/shopify/setup-meta` | shopifySetupMeta | none (JWT + tenant; no permission key) |
| GET | `/apps/connections/:id/install-url` | installUrl | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/apps/shopify/install` | shopifyInstallLanding | Public (no JWT) |
| GET | `/apps/shopify/start/:requestToken` | shopifyStartFromToken | Public (no JWT) |
| GET | `/apps/shopify/status` | shopifyStatus | none (JWT + tenant; no permission key) |
| GET | `/apps/shopify/callback` | shopifyCallback | Public (no JWT) |
### `backend/src/apps/connection-requests.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/apps/connection-states` | connectionStates | none (JWT + tenant; no permission key) |
| GET | `/apps/notifications` | listNotifications | none (JWT + tenant; no permission key) |
| POST | `/apps/notifications/:id/read` | markRead | none (JWT + tenant; no permission key) |
| GET | `/apps/:provider/request` | getRequest | none (JWT + tenant; no permission key) |
| POST | `/apps/:provider/request` | createRequest | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| DELETE | `/apps/:provider/request` | cancelRequest | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
### `backend/src/apps/core/gdpr-webhooks.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/webhooks/shopify/compliance/customers-data-request` | customersDataRequest | Public (no JWT) |
| POST | `/webhooks/shopify/compliance/customers-redact` | customersRedact | Public (no JWT) |
| POST | `/webhooks/shopify/compliance/shop-redact` | shopRedact | Public (no JWT) |
### `backend/src/apps/core/webhook-ingest.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/webhooks/:provider` | ingestProvider | Public (no JWT) |
| POST | `/webhooks/:provider/:connectionId` | ingestWithConnection | Public (no JWT) |
### `backend/src/apps/platform-apps.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/apps/alerts` | alerts | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/inventory-consistency` | inventoryConsistency | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/webhook-callbacks` | webhookCallbacks | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/intigo/regions/unmatched` | intigoUnmatchedRegions | SuperAdminOrTenantsManageGuard (platform) |
| PATCH | `/platform/apps/intigo/regions/:id` | intigoMapRegion | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/tenants` | tenants | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/shopify/register` | registerShopifyApp | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/connections/:id/receipts` | receipts | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/connections/:id/diagnose-webhooks` | diagnoseWebhooks | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/connections/:id/receipts/:receiptId/retry` | retryReceipt | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/connections/:id/webhooks` | listWebhooks | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/connections/:id/webhooks/reregister` | reregisterWebhooks | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/connections/:id/reauthorize` | reauthorize | SuperAdminOrTenantsManageGuard (platform) |
### `backend/src/apps/platform-connection-requests.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/apps/requests/count` | openCount | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/requests` | list | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/requests/:id` | getOne | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/requests/:id/in-progress` | markInProgress | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/requests/:id/reject` | reject | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/requests/:id/register` | register | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/requests/:id/regenerate-install-link` | regenerateInstallLink | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/setup-meta/shopify` | setupMeta | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/platform/apps/notifications` | listNotifications | SuperAdminOrTenantsManageGuard (platform) |
| POST | `/platform/apps/notifications/:id/read` | markRead | SuperAdminOrTenantsManageGuard (platform) |
### `backend/src/auth/auth.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/auth/register` | register | Public (no JWT) |
| POST | `/auth/login` | login | Public (no JWT) |
| POST | `/auth/login/totp` | loginTotp | Public (no JWT) |
| POST | `/auth/platform/login` | platformLogin | Public (no JWT) |
| POST | `/auth/admin/login` | adminLoginAlias | Public (no JWT) |
| POST | `/auth/refresh` | refresh | Public (no JWT) |
| GET | `/auth/google` | googleAuth | Public (no JWT) |
| GET | `/auth/google/callback` | googleCallback | Public (no JWT) |
| POST | `/auth/google/complete-signup` | completeGoogleSignup | Public (no JWT) |
| POST | `/auth/logout` | logout | none (JWT + tenant; no permission key) |
| GET | `/auth/me` | me | none (JWT + tenant; no permission key) |
| GET | `/auth/workspaces` | listWorkspaces | none (JWT + tenant; no permission key) |
| POST | `/auth/switch-workspace` | switchWorkspace | none (JWT + tenant; no permission key) |
| POST | `/auth/workspaces` | createWorkspace | none (JWT + tenant; no permission key) |
| GET | `/auth/admin/totp/status` | totpStatus | none (JWT + tenant; no permission key) |
| POST | `/auth/admin/totp/setup` | totpSetup | none (JWT + tenant; no permission key) |
| POST | `/auth/admin/totp/enable` | totpEnable | none (JWT + tenant; no permission key) |
| POST | `/auth/admin/totp/verify` | totpVerify | none (JWT + tenant; no permission key) |
### `backend/src/calendar/calendar.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/calendar` | range | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key |
| GET | `/calendar/reminders` | reminders | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key |
| POST | `/calendar/events` | create | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key |
| PATCH | `/calendar/events/:id` | update | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key ; handler: inline membershipRole check, handler uses MembershipRole for authz |
| DELETE | `/calendar/events/:id` | remove | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key ; handler: inline membershipRole check, handler uses MembershipRole for authz |
| POST | `/calendar/events/:id/restore` | restore | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key ; handler: inline membershipRole check, handler uses MembershipRole for authz |
| GET | `/calendar/holidays` | holidays | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/calendar/holidays` | upsertHoliday | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| DELETE | `/calendar/holidays/:id` | deleteHoliday | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
### `backend/src/confirmation/confirmation.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/confirmation/stream` | stream | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/supervisor/stream` | supervisorStream | RequirePermission(supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/session` | session | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/session/start` | start | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/session/pause` | pause | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/session/resume` | resume | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/session/end` | end | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/presence` | presence | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/release-locks` | releaseLocks | RequirePermission(confirmation.view \| confirmation.act) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/stats` | stats | RequirePermission(confirmation.view \| confirmation.view_assigned \| supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/nav-badge` | navBadge | RequirePermission(confirmation.view \| confirmation.view_assigned \| supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/next` | next | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/boot` | boot | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/prefetch` | prefetch | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/heartbeat` | heartbeat | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/my-callbacks` | myCallbacks | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/scheduled-callbacks` | scheduledCallbacks | RequirePermission(confirmation.view \| supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/outcome` | outcome | RequirePermission(confirmation.act) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/recall-outcome` | recallOutcome | RequirePermission(confirmation.act) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/skip` | skip | RequirePermission(confirmation.act) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/undo/:attemptId` | undo | RequirePermission(confirmation.act) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/settings` | getSettings | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/confirmation/settings` | patchSettings | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: handler uses MembershipRole for authz |
| GET | `/confirmation/agent-scores` | listAgentScores | RequirePermission(supervision.view \| confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/agent-scores/recompute` | recomputeAgentScores | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PATCH | `/confirmation/agent-scores/:userId/pin` | pinAgentTier | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/confirmation/assignment/supervision` | assignmentSupervision | RequirePermission(supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/assignment/orders/:id/reassign` | assignmentReassign | RequirePermission(orders.assign) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/assignment/reassign-offline` | assignmentReassignOffline | RequirePermission(orders.assign) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/unreachable` | unreachable | RequirePermission(supervision.view \| orders.assign) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/orders/:id/attempts` | attempts | RequirePermission(confirmation.view \| supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/confirmation/prefs` | prefs | RequirePermission(confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/order/:id/upsell-offer-proposed` | markUpsellOfferProposed | RequirePermission(confirmation.act \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/confirmation/order/:id` | patchOrder | RequirePermission(confirmation.act \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/confirmation/members/:membershipId/daily-goal` | setGoal | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/supervisor/board` | supervisorBoard | RequirePermission(supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/supervisor/release/:orderId` | supervisorRelease | RequirePermission(supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/supervisor/force-presence` | supervisorForcePresence | RequirePermission(supervision.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/dispatch-rules` | listRules | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/dispatch-rules` | upsertRule | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| DELETE | `/confirmation/dispatch-rules/:id` | deleteRule | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/confirmation/teams` | listTeams | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/confirmation/teams` | upsertTeam | RequirePermission(confirmation.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/confirmation/upsell-points.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/confirmation/upsell-points/me` | me | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/confirmation/upsell-points/me/summary` | summary | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/confirmation/upsell-points/preview/:orderId` | preview | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/confirmation/upsell-points/offers` | offers | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/confirmation/upsell-points/rules` | rules | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/confirmation/upsell-points/rules` | publish | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/confirmation/upsell-points/leaderboard` | leaderboard | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/confirmation/upsell-points/adjust` | adjust | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/confirmation/upsell-points/offers` | upsertOffer | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/confirmation/upsell-points/suggestions` | suggestions | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| POST | `/confirmation/upsell-points/events` | offerEvent | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/confirmation/upsell-points/analytics` | analytics | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| PATCH | `/confirmation/upsell-points/offers/:id` | patchOffer | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
### `backend/src/dashboard/dashboard.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/dashboard/attention` | attention | RequirePermission(orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/dashboard/overview` | overview | RequirePermission(orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/finance/finance.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/finance/overview` | overview | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/settings` | getSettings | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PATCH | `/finance/settings` | patchSettings | RequirePermission(finance.manage) + TenantRoles(OWNER) |
| GET | `/finance/remittances` | listRemittances | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/reconciliation` | reconciliation | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/remittances` | createRemittance | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/remittances/:id/match` | match | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/categories` | categories | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/expenses` | expenses | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/expenses` | createExpense | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| DELETE | `/finance/expenses/:id` | deleteExpense | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/expenses/recurring` | createRecurring | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/expenses/export.csv` | exportExpenses | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/employees` | employees | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/employees` | upsertEmployee | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/commission-rules` | commissionRule | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/advances` | advance | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/payroll/build` | buildPayroll | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/payroll/:id/paid` | markPaid | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/payroll/:id/payslip.txt` | payslip | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/suppliers/summary` | suppliersSummary | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/mf-check` | supplierMfCheck | RequirePermission(procurement.view) |
| GET | `/finance/suppliers` | suppliers | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id` | supplier | RequirePermission(procurement.view) |
| POST | `/finance/suppliers` | createSupplier | RequirePermission(procurement.manage) |
| PATCH | `/finance/suppliers/:id` | updateSupplier | RequirePermission(procurement.manage) |
| DELETE | `/finance/suppliers/:id` | archiveSupplier | RequirePermission(procurement.manage) |
| POST | `/finance/suppliers/:id/reveal-rib` | revealSupplierRib | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id/purchases` | supplierPurchases | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id/receipts` | supplierReceipts | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id/payments` | supplierPaymentsTab | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id/products` | supplierProducts | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id/expenses` | supplierExpenses | RequirePermission(procurement.view) |
| GET | `/finance/suppliers/:id/documents` | supplierDocuments | RequirePermission(procurement.view) |
| POST | `/finance/suppliers/:id/documents` | addSupplierDocument | RequirePermission(procurement.manage) |
| GET | `/finance/suppliers/:id/history` | supplierHistory | RequirePermission(procurement.view) |
| GET | `/finance/purchases` | purchases | RequirePermission(procurement.view) |
| GET | `/finance/purchases/suggestions` | purchaseSuggestions | RequirePermission(procurement.view) |
| GET | `/finance/purchases/:id` | purchase | RequirePermission(procurement.view) |
| POST | `/finance/purchases` | createPurchase | RequirePermission(procurement.manage) |
| PATCH | `/finance/purchases/:id` | updatePurchase | RequirePermission(procurement.manage) |
| POST | `/finance/purchases/:id/send` | sendPurchase | RequirePermission(procurement.manage) |
| POST | `/finance/purchases/:id/cancel` | cancelPurchase | RequirePermission(procurement.manage) |
| POST | `/finance/purchases/:id/close` | closePurchase | RequirePermission(procurement.manage) |
| POST | `/finance/purchases/:id/receive` | receivePurchase | RequirePermission(procurement.manage) |
| GET | `/finance/purchases/:id/pdf` | purchasePdf | RequirePermission(procurement.view) |
| GET | `/finance/receipts` | receipts | RequirePermission(procurement.view) |
| GET | `/finance/payables` | payables | RequirePermission(procurement.view \| finance.view) |
| GET | `/finance/supplier-payments` | supplierPayments | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/supplier-payments` | createSupplierPayment | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/reports` | reports | RequirePermission(finance.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/finance/attachments` | upload | RequirePermission(finance.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/finance/attachments/file` | file | none (JWT + tenant; no permission key) |
### `backend/src/fulfillment/carrier-stage-mapping.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/fulfillment/carrier-stage-mappings` | list | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PUT | `/fulfillment/carrier-stage-mappings` | set | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
### `backend/src/fulfillment/shipper/shipper-webhook.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/webhooks/fulfillment/shipper/:accountId` | ingest | Public (no JWT) |
### `backend/src/fulfillment/shipper/shipper.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/fulfillment/shipper/test` | test | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/connect` | connect | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/disconnect` | disconnect | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/fulfillment/shipper/account` | account | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/fulfillment/shipper/settings` | settings | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/sync` | sync | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/fulfillment/shipper/product-links` | productLinkTable | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/fulfillment/shipper/product-links/options` | productLinkOptions | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/product-links/:variantId` | setProductLink | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/fulfillment/shipper/divisions` | divisions | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/fulfillment/shipper/unmapped` | unmapped | RequirePermission(delivery.view \| products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/unmapped/:id/link` | link | RequirePermission(delivery.manage \| products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/orders/send` | send | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/fulfillment/shipper/orders/:id/cancel` | cancel | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
### `backend/src/geo/geo.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/geo/coverage` | coverageSnapshot | RequirePermission(confirmation.act \| orders.manage \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/geo/search` | search | RequirePermission(confirmation.act \| orders.manage \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/health/health.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/health/print` | print | SuperAdminOrTenantsManageGuard (platform) |
| GET | `/health` | check | Public (no JWT) |
### `backend/src/inventory/inventory.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/inventory/wms/warehouses/:warehouseId/tree` | wmsTree | RequirePermission(wms.view \| inventory.view \| wms.labels) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/locations/:locationId/stock` | wmsLocationStock | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout` | wmsLayoutGet | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| PUT | `/inventory/wms/warehouses/:warehouseId/layout/draft` | wmsLayoutSaveDraft | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/layout/diff` | wmsLayoutDiff | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/layout/publish` | wmsLayoutPublish | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/layout/rollback/:versionId` | wmsLayoutRollback | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/layout/preview` | wmsLayoutPreview | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/layout/validate` | wmsLayoutValidate | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/layout/check-removal` | wmsLayoutCheckRemoval | RequirePermission(wms.layout) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/live` | wmsLayoutLive | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/occupancy` | wmsLayoutOccupancy | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/search` | wmsLayoutSearch | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/bins/:locationId` | wmsLayoutBinDetail | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/picks` | wmsLayoutPicks | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/putaway-suggestions` | wmsLayoutPutawaySuggestions | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/waves/:waveId/path` | wmsLayoutWavePath | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/layout/stream` | wmsLayoutStream | RequirePermission(wms.view \| wms.layout \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/locations/bulk` | wmsBulkLocations | RequirePermission(wms.view \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/move` | wmsMove | RequirePermission(wms.move \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/putaway` | wmsCreatePutaway | RequirePermission(wms.putaway \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| GET | `/inventory/wms/putaway` | wmsListPutaway | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/putaway/:taskId` | wmsGetPutaway | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/putaway/:taskId/lines/:lineId/confirm` | wmsConfirmPutaway | RequirePermission(wms.putaway \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/tasks` | wmsCreatePickTasks | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves` | wmsCreateWave | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| GET | `/inventory/wms/pick/board-kpis` | wmsBoardKpis | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/wave-suggestions` | wmsWaveSuggestions | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/waves` | wmsListWaves | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/waves/:waveId` | wmsGetWave | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/waves/:waveId/orders` | wmsWaveOrders | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/waves/:waveId/lines` | wmsWaveLines | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/claim` | wmsClaimWave | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/assign` | wmsAssignWave | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/pick/waves/:waveId/lines/:lineId/confirm` | wmsConfirmWaveLine | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/pack/next-scan` | wmsWaveMonoNextScan | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/pack/tote` | wmsWaveMultiTote | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/pack/mark-packed` | wmsWaveMarkPacked | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/labels.pdf` | wmsWaveLabelsPdf | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/waves/:waveId/pack/label-only` | wmsWaveLabelOnlyPack | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| GET | `/inventory/wms/pick/board` | wmsPickBoard | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/pick/tasks/:taskId/claim` | wmsClaimPickTask | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/tasks/:taskId/assign` | wmsAssignPickTask | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/wms/pick/tasks` | wmsListPickTasks | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/tasks/:taskId` | wmsGetPickTask | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/pick/tasks/:taskId/lines/:lineId/confirm` | wmsConfirmPick | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pick/tasks/:taskId/lines/:lineId/short` | wmsShortPick | RequirePermission(wms.pick \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| GET | `/inventory/wms/pick/waves/:waveId/consolidated` | wmsWaveConsolidated | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pick/waves/:waveId/sort` | wmsWaveSort | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/pack/queue` | wmsPackQueue | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/pack/:orderId/start` | wmsPackStart | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| GET | `/inventory/wms/pack/:orderId` | wmsPackGet | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/pack/:orderId/scan` | wmsPackScan | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pack/:orderId/complete` | wmsPackComplete | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pack/:orderId/lines/:lineId/missing` | wmsPackMissing | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pack/:orderId/lines/:lineId/confirm` | wmsPackManualConfirm | RequirePermission(wms.pack.manual_confirm) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/pack/:orderId/reset` | wmsPackReset | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|PREPARATEUR) |
| POST | `/inventory/wms/variants/:variantId/barcode` | wmsBarcode | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/wms/variants/:variantId/barcodes` | wmsListBarcodes | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/resolve-barcode` | wmsResolveBarcode | RequirePermission(inventory.view \| wms.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/wms/staff/:userId` | wmsStaffGet | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/staff/:userId` | wmsStaffSet | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/wms/my-warehouses` | wmsMyWarehouses | RequirePermission(wms.view \| inventory.view \| wms.labels) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/staff-unassigned` | wmsStaffUnassigned | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/labels/locations` | wmsLabelLocations | RequirePermission(wms.labels \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/labels/products` | wmsLabelProducts | RequirePermission(wms.labels \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/warehouses` | listWarehouses | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/warehouses` | createWarehouse | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/warehouses/:id` | updateWarehouse | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/warehouses/reorder` | reorderWarehouses | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/warehouses/channel-mappings` | channelMappings | RequirePermission(inventory.view \| products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/warehouses/shopify-mappings` | shopifyMappingsAlias | RequirePermission(inventory.view \| products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/warehouses/sync-channel-locations` | syncChannelLocations | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/warehouses/sync-shopify-locations` | syncShopifyLocationsAlias | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/warehouses/:id/archive` | archiveWarehouse | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/warehouses/:id/restore` | restoreWarehouse | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| DELETE | `/inventory/warehouses/:id` | deleteWarehouseAlias | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products` | listProducts | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products/page` | productsPage | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products/stats` | productStats | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products/unmapped-count` | productUnmappedCount | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products/export` | exportProducts | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/products` | createProduct | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/products/import` | importProducts | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products/:id` | getProduct | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/products/:id/archive` | archiveProduct | RequirePermission(products.delete) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/brand-listings/:id` | patchBrandListing | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/products/:id` | patchProduct | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products-stock-policies` | listStockPolicies | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/variants/search` | searchVariants | RequirePermission(products.view \| inventory.view \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/variants/:id/movements` | movements | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/variants/:id/reorder-point` | reorderPoint | RequirePermission(inventory.adjust \| products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/variants/:id` | patchVariant | RequirePermission(products.manage \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/categories` | listCategories | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/categories/assign` | assignCategory | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/categories/import-shopify` | importCategoriesFromShopify | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/categories` | createCategory | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/categories/:id` | updateCategory | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/categories/:id/archive` | archiveCategory | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/categories/:id/restore` | restoreCategory | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/stock-sync` | listStockSync | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/stock-sync/:connectionId` | setStockSyncEnabled | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/stock-sync/:connectionId/push` | setStockPushEnabled | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/stock-sync/:connectionId/locations` | setStockPushLocations | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/stock-sync/:connectionId/push-now` | pushStockNow | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/catalog-sync/overview` | catalogSyncOverview | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/unmapped` | unmapped | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/mappings/:id/link` | linkMapping | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/order-lines/backfill` | backfillOrderLines | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/unmapped/link-group` | linkOrderLineGroup | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/receive` | receive | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/receive/recent` | recentReceipts | RequirePermission(inventory.view \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/stock/count-sheet` | countSheet | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/stock/count` | count | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/adjust` | adjust | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/transfer` | transfer | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/stock-rules` | listStockRules | RequirePermission(orders.settings \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/stock-rules` | createStockRule | RequirePermission(orders.settings) |
| PATCH | `/inventory/stock-rules/:id` | updateStockRule | RequirePermission(orders.settings) |
| DELETE | `/inventory/stock-rules/:id` | deleteStockRule | RequirePermission(orders.settings) |
| POST | `/inventory/levels/bucket-move` | bucketMove | RequirePermission(inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/orders/:orderId/warehouse-options` | orderWarehouseOptions | RequirePermission(inventory.view \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/orders/prepare-preview` | preparePreview | RequirePermission(inventory.view \| orders.manage \| delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/orders/prepare-force-stock` | prepareForceStock | RequirePermission(inventory.adjust \| orders.manage \| delivery.manage) |
| POST | `/inventory/orders/:orderId/warehouse` | changeOrderWarehouse | RequirePermission(inventory.adjust \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/settings` | settings | RequirePermission(inventory.view \| products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/settings` | patchSettings | RequirePermission(products.settings \| orders.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/qc-items` | qcItems | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/settings/reservation-mode/preview` | reservationModePreview | RequirePermission(products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/settings/reservation-mode` | switchReservationMode | RequirePermission(products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/settings/wms/disable-preview` | wmsDisablePreview | RequirePermission(products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/settings/wms/disable` | wmsDisableApply | RequirePermission(products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/settings/reservation-mode/job` | reservationModeJob | RequirePermission(products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/settings/switch-source` | switchSource | RequirePermission(products.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/catalog/sync/:connectionId` | syncCatalog | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/catalog/compare/:connectionId` | compareCatalog | RequirePermission(products.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/stock/variants` | listStockVariants | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/stock/stats` | stockStats | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/movements` | listMovementsLedger | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/stock/levels` | levels | RequirePermission(inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/stock/preview` | previewStock | RequirePermission(inventory.view \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/import-csv` | importCsv | RequirePermission(products.manage \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/inventory/variants/:id/bundle` | setBundle | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/quantity-offers/candidates` | offerCandidates_list | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/quantity-offers/candidates/count` | offerCandidates_count | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/quantity-offers/candidates/confirm` | offerCandidates_confirm | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/quantity-offers/candidates/ignore` | offerCandidates_ignore | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/quantity-offers/candidates/channel/confirm` | offerCandidates_confirmChannel | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/quantity-offers/candidates/channel/ignore` | offerCandidates_ignoreChannel | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/quantity-offers/candidates/reset-ignored` | offerCandidates_resetIgnored | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/sku-conflicts` | skuConflicts_list | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/sku-conflicts/count` | skuConflicts_count | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/sku-conflicts/same` | skuConflicts_same | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/sku-conflicts/different` | skuConflicts_different | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/products/:id/quantity-offers` | quantityOffersOverview | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/products/:id/quantity-offers` | applyQuantityOffers | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| DELETE | `/inventory/variants/:id/quantity-offer` | removeQuantityOffer | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/packs` | listPacks | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/packs/candidates` | listKitCandidates | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/inventory/packs/candidates/count` | countKitCandidates | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/packs/candidates/ignore` | ignoreKitCandidates | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/packs/define` | definePack | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/packs/:id` | getPack | RequirePermission(products.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/inventory/packs` | createPack | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PATCH | `/inventory/packs/:id` | updatePack | RequirePermission(products.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
### `backend/src/inventory/offers.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/offers/defaults` | defaults | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| PUT | `/offers/defaults` | setDefaults | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/offers/variants` | variants | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/offers/availability` | availability | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/offers/catalog` | catalog | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/offers/suggestions` | suggestions | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/offers/detected` | detected | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| PUT | `/offers/variants/:variantId` | setVariant | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
### `backend/src/inventory/wms-etiquetage.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/inventory/wms/etiquetage/queue` | queue | RequirePermission(wms.pack \| inventory.adjust \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/etiquetage/station` | station | RequirePermission(wms.pack \| inventory.adjust \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/etiquetage/batch-print` | batchPrint | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/etiquetage/scan` | scan | RequirePermission(wms.pack \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
### `backend/src/inventory/wms-handout.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/inventory/wms/handouts/photos/file` | file | Public (no JWT) |
| GET | `/inventory/wms/handouts/mine` | mine | RequirePermission(wms.handouts.manage \| wms.pack \| wms.pick \| wms.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/templates` | templates | RequirePermission(wms.handouts.manage \| wms.pack \| wms.pick \| wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/pack-formats` | packFormats | RequirePermission(wms.handouts.manage \| wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/templates/suggestions` | suggestions | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/templates/ensure-missing` | ensureMissingTemplates | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/templates` | createTemplate | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| PATCH | `/inventory/wms/handouts/templates/:id` | updateTemplate | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/templates/:id/labels` | templateLabels | RequirePermission(wms.handouts.manage \| wms.pack \| wms.pick \| wms.labels) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/prepack/stock` | prepackStock | RequirePermission(wms.handouts.manage \| wms.view \| inventory.view \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/prepack/waiting` | prepackWaiting | RequirePermission(wms.handouts.manage \| wms.view \| inventory.view \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/prepack/unpack` | unpack | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/prepack/labels-removed` | labelsRemoved | RequirePermission(wms.handouts.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/prepack/orders` | prepackForOrders | RequirePermission(orders.view \| orders.view_assigned \| wms.pack \| wms.view \| wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/packer-stats` | packerStats | RequirePermission(wms.handouts.manage \| wms.pack \| wms.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/sources` | sources | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/workers` | workers | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/photos` | uploadPhoto | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/overdue` | overdue | RequirePermission(wms.handouts.manage \| wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts` | list | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/history` | history | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts` | open | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/handouts/:id` | detail | RequirePermission(wms.handouts.manage \| wms.pack \| wms.pick \| wms.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/:id/lines` | addLines | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/:id/prepack` | declare | RequirePermission(wms.handouts.manage \| wms.pack \| wms.pick) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/:id/return` | returnLines | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/:id/finish` | finish | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/handouts/:id/close` | close | RequirePermission(wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
### `backend/src/inventory/wms-structure.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/inventory/wms/structure/settings` | getSettings | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| PUT | `/inventory/wms/structure/settings` | putSettings | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/wms/warehouses/:warehouseId/structure` | get | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/zones` | createZone | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PATCH | `/inventory/wms/warehouses/:warehouseId/structure/zones/:areaId` | renameZone | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/racks/preview` | previewRacks | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/racks` | createRacks | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/levels` | addLevel | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/bins` | addBins | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/aisles/rename` | renameAisle | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PATCH | `/inventory/wms/warehouses/:warehouseId/locations/:locationId` | renameLocation | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/deactivate/check` | checkDeactivate | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/deactivate` | deactivate | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/organize/preview` | previewOrganize | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/organize` | organize | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/inventory/wms/warehouses/:warehouseId/structure/unorganized/archive-empty` | archiveEmptyUnorganized | RequirePermission(wms.layout \| inventory.adjust) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/inventory/wms/warehouses/:warehouseId/locations` | listLocations | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/locations/:locationId` | locationDetail | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/warehouses/:warehouseId/putaway-suggestion` | putawaySuggestion | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
### `backend/src/inventory/wms-team.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/inventory/wms/team/board` | board | RequirePermission(wms.team.view \| wms.all_warehouses) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/team/handout` | handout | RequirePermission(wms.team.view \| wms.all_warehouses) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/team/prep` | prep | RequirePermission(wms.team.view \| wms.all_warehouses) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/team/fulfillment` | fulfillment | RequirePermission(wms.team.view \| wms.all_warehouses) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/team/workers/:userId` | worker | RequirePermission(wms.team.view \| wms.all_warehouses) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/inventory/wms/team/me` | mine | RequirePermission(wms.pick \| wms.pack \| wms.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
### `backend/src/mobile/mobile.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/v1/app/config` | appConfig | Public (no JWT) |
| GET | `/v1/app/config/me` | appConfigMe | none (JWT + tenant; no permission key) |
| POST | `/v1/auth/login` | login | Public (no JWT) |
| POST | `/v1/auth/refresh` | refresh | Public (no JWT) |
| POST | `/v1/auth/pin` | setPin | none (JWT + tenant; no permission key) |
| DELETE | `/v1/auth/pin` | clearPin | none (JWT + tenant; no permission key) |
| GET | `/v1/auth/devices` | listDevices | none (JWT + tenant; no permission key) |
| DELETE | `/v1/auth/devices/:sessionId` | revokeOwnDevice | none (JWT + tenant; no permission key) |
| DELETE | `/v1/staff/:userId/devices/:sessionId` | revokeStaffDevice | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/v1/scan/resolve` | scanResolve | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key |
| POST | `/v1/sync/mutations` | syncMutation | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key |
| GET | `/v1/sync/tasks` | syncTasks | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) — no permission key |
| GET | `/v1/wms/warehouses/:warehouseId/layout/live` | layoutLive | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/layout/occupancy` | layoutOccupancy | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/layout/search` | layoutSearch | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/layout/bins/:locationId` | layoutBin | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/structure` | structureTree | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/locations` | structureLocations | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/locations/:locationId` | structureLocation | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/v1/wms/warehouses/:warehouseId/putaway-suggestion` | putawaySuggestion | RequirePermission(wms.view \| inventory.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/v1/push/register` | pushRegister | none (JWT + tenant; no permission key) |
| DELETE | `/v1/push/register` | pushUnregister | none (JWT + tenant; no permission key) |
| POST | `/v1/confirmation/call-meta` | callMeta | RequirePermission(confirmation.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
### `backend/src/orders/lead-import.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/orders/lead-imports/preview` *(uncommitted)* | preview | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: assertManager OWNER\|TENANT_ADMIN |
| POST | `/orders/lead-imports` *(uncommitted)* | start | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: assertManager OWNER\|TENANT_ADMIN |
| GET | `/orders/lead-imports` *(uncommitted)* | list | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: assertManager OWNER\|TENANT_ADMIN |
| GET | `/orders/lead-imports/report` *(uncommitted)* | report | RequirePermission(orders.manage \| analytics.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/lead-imports/:id` *(uncommitted)* | get | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: assertManager OWNER\|TENANT_ADMIN |
| POST | `/orders/lead-imports/:id/cancel` *(uncommitted)* | cancel | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: assertManager OWNER\|TENANT_ADMIN |
### `backend/src/orders/order-workflow.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/workflow/stages` | stages | RequirePermission(orders.view \| orders.view_assigned \| orders.settings \| confirmation.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/workflow/stages` | create | RequirePermission(orders.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/workflow/stages/reorder` | reorder | RequirePermission(orders.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/workflow/stages/:id` | update | RequirePermission(orders.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/workflow/stages/:id/duplicate` | duplicate | RequirePermission(orders.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| DELETE | `/workflow/stages/:id` | remove | RequirePermission(orders.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/workflow/orders/:orderId/move` | move | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
### `backend/src/orders/orders.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/orders/stream` | stream | RequirePermission(orders.view \| orders.view_assigned \| returns.view \| confirmation.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders` | list | RequirePermission(orders.view \| orders.view_assigned \| returns.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/ids` | listIds | RequirePermission(orders.view \| orders.view_assigned \| returns.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/counts` | counts | RequirePermission(orders.view \| orders.view_assigned \| returns.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/lifecycle` | lifecycle | RequirePermission(orders.view \| orders.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/sources` | sources | RequirePermission(orders.view \| orders.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/phone-stats` | phoneStats | RequirePermission(orders.view \| orders.view_assigned \| returns.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/lookup` | lookup | RequirePermission(orders.view \| orders.view_assigned \| confirmation.view \| confirmation.view_assigned) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/:id/timeline` | getTimeline | RequirePermission(orders.view \| orders.view_assigned \| returns.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/orders/:id/timeline/notes` | postTimelineNote | RequirePermission(orders.manage \| orders.view \| orders.view_assigned \| returns.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/orders/:id` | getOne | RequirePermission(orders.view \| orders.view_assigned \| returns.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/orders/:id/status` | patchStatus | RequirePermission(orders.manage \| returns.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/orders/bulk-status` | bulkStatus | RequirePermission(orders.manage \| returns.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/orders/:id/label` | patchLabel | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/orders/:id/address` | patchAddress | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/orders/:id/carrier` | patchCarrier | RequirePermission(orders.manage \| delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/orders` | create | RequirePermission(orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; service: isFree / skipConfirmation only OWNER\|TENANT_ADMIN |
| DELETE | `/orders/:id` | remove | RequirePermission(orders.delete) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/platform-admin/platform-admins.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/admins` | list | Platform RequirePermission(USERS_READ) |
| POST | `/platform/admins` | create | PlatformRoles(SUPER_ADMIN) |
| PATCH | `/platform/admins/:id/permissions` | replacePermissions | PlatformRoles(SUPER_ADMIN) |
| POST | `/platform/admins/:id/disable` | disable | PlatformRoles(SUPER_ADMIN) |
| POST | `/platform/admins/:id/enable` | enable | PlatformRoles(SUPER_ADMIN) |
### `backend/src/platform-admin/platform-audit.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/audit-logs` | list | Platform RequirePermission(AUDIT_READ) |
### `backend/src/platform-admin/platform-company.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/company` | get | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/company` | update | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
### `backend/src/platform-admin/platform-dashboard.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/dashboard` | summary | PlatformRoleGuard (any platform admin) |
### `backend/src/platform-admin/platform-invitations.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/platform/admins/invitations` | create | PlatformRoles(SUPER_ADMIN) |
| GET | `/platform/admins/invitations` | list | Platform RequirePermission(USERS_READ) |
| DELETE | `/platform/admins/invitations/:id` | revoke | PlatformRoles(SUPER_ADMIN) |
| POST | `/platform/invitations/accept` | accept | Public (no JWT) |
### `backend/src/platform-admin/platform-tenants.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/platform/tenants` | list | Platform RequirePermission(TENANTS_READ) |
| GET | `/platform/tenants/:id` | get | Platform RequirePermission(TENANTS_READ) |
| GET | `/platform/tenants/:id/members` | members | Platform RequirePermission(TENANTS_READ) |
| GET | `/platform/tenants/:id/invitations` | invitations | Platform RequirePermission(TENANTS_READ) |
| POST | `/platform/tenants/:id/invitations/:invitationId/resend` | resendInvitation | Platform RequirePermission(TENANTS_MANAGE) |
| POST | `/platform/tenants/:id/invitations/:invitationId/revoke` | revokeInvitation | Platform RequirePermission(TENANTS_MANAGE) |
| GET | `/platform/tenants/:id/connections` | connections | Platform RequirePermission(TENANTS_READ) |
| GET | `/platform/tenants/:id/activity` | activity | Platform RequirePermission(AUDIT_READ) |
| POST | `/platform/tenants` | create | Platform RequirePermission(TENANTS_MANAGE) |
| POST | `/platform/tenants/:id/owner/reset-password` | resetOwnerPassword | Platform RequirePermission(USERS_MANAGE) |
| POST | `/platform/tenants/:id/members/:membershipId/disable` | disableMember | Platform RequirePermission(USERS_MANAGE) |
| POST | `/platform/tenants/:id/members/:membershipId/enable` | enableMember | Platform RequirePermission(USERS_MANAGE) |
### `backend/src/pos/pos.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/pos/register` | getRegister | RequirePermission(pos.sell \| pos.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/pos/register` | patchRegister | RequirePermission(pos.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/pos/catalog` | catalog | RequirePermission(pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/pos/categories` | categories | RequirePermission(pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/pos/customers` | customers | RequirePermission(pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/pos/sales` | finalize | RequirePermission(pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/pos/sales` | listSales | RequirePermission(pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/pos/sales/:id` | getSale | RequirePermission(pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/pos/sales/:id/cancel` | cancel | RequirePermission(pos.cancel \| pos.sell) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/pos/close` | closeSummary | RequirePermission(pos.sell \| pos.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/pos/close` | submitClose | RequirePermission(pos.sell \| pos.settings) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/sales-channels/sales-channels.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/sales-channels/boutiques` | boutiques | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/sales-channels/boutiques` | createBoutique | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| PATCH | `/sales-channels/boutiques/:id` | updateBoutique | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/sales-channels/boutiques/:id/default` | defaultBoutique | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| DELETE | `/sales-channels/boutiques/:id` | deleteBoutique | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/sales-channels/channels` | channelsList | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/sales-channels/channels` | createChannel | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| PATCH | `/sales-channels/channels/:id` | updateChannel | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/sales-channels/channels/:id/separate` | separateChannel | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/sales-channels/channels/:id/default` | defaultChannel | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| DELETE | `/sales-channels/channels/:id` | deleteChannel | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| POST | `/sales-channels/channels/:id/restore` | restoreChannel | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/sales-channels/channels/:id/overview` | channelOverview | TenantRoles(OWNER\|TENANT_ADMIN) — no permission key |
| GET | `/sales-channels/options` | options | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
### `backend/src/scan/scan.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/scan/resolve` | resolve | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) — no permission key ; handler: inline membershipRole check, handler uses MembershipRole for authz |
| GET | `/scan/peek/:token` | peek | Public (no JWT) |
| POST | `/shipping/manifests/:id/courier-link` | courierLink | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| GET | `/courier/m/:token` | courierManifest | Public (no JWT) |
| GET | `/courier/m/:token/orders/:orderId` | courierOrder | Public (no JWT) |
| POST | `/courier/m/:token/orders/:orderId/outcome` | courierOutcome | Public (no JWT) |
| GET | `/courier/cash` | cashSummary | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) — no permission key |
### `backend/src/shipping/intigo/intigo-webhook.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/webhooks/shipping/intigo/:accountId` | ingest | Public (no JWT) |
### `backend/src/shipping/intigo/intigo.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/shipping/intigo/test` | test | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/connect` | connect | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/disconnect` | disconnect | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/intigo/account` | account | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/webhook-test` | testWebhook | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/webhook-secret` | generateWebhookSecret | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/intigo/accounts/:id/settings` | updateSettings | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/intigo/accounts/:id/pickup-addresses` | pickupAddresses | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/pickup-addresses/sync` | syncPickupAddresses | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/pickup-addresses` | createPickupAddress | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/regions/sync` | syncRegions | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/intigo/regions` | regions | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/cancel` | cancel | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/change-address` | changeAddress | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/change-phone` | changePhone | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/change-price` | changePrice | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/intigo/orders/:orderId` | patch | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/relance` | relance | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/report-delay` | reportDelay | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/reroute` | reroute | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/orders/:orderId/exchange` | exchange | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/intigo/accounts/:id/finance/payment-requests` | paymentRequests | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/intigo/accounts/:id/finance/payment-request` | createPaymentRequest | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) ; handler: inline membershipRole check, handler uses MembershipRole for authz |
### `backend/src/shipping/scan-dispatch.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/shipping/scan-dispatch` | state | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/to-print` | toPrint | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/printed` | printed | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/missing` | missing | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/index` | index | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/shipping/scan-dispatch/scan` | scan | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| DELETE | `/shipping/scan-dispatch/items/:orderId` | remove | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| PATCH | `/shipping/scan-dispatch/items/:orderId` | correct | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/shipping/scan-dispatch/add-printed` | addPrinted | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/shipping/scan-dispatch/close` | close | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| PUT | `/shipping/scan-dispatch/filter` | filter | RequirePermission(delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/shipping/scan-dispatch/send` | send | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/shipping/scan-dispatch/retry` | retry | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/today` | today | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/page` | page | RequirePermission(manifests.view \| delivery.manage \| orders.manage \| wms.pack) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/nav-badge` | navBadge | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/history` | history | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| GET | `/shipping/scan-dispatch/bordereaux` | manifests | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
| POST | `/shipping/scan-dispatch/bordereaux/:id/printed` | manifestPrinted | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|PREPARATEUR) |
### `backend/src/shipping/shipping.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/shipping/settings` | getSettings | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/settings` | patchSettings | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/orders/:id/delivery-date` | patchDeliveryDate | RequirePermission(orders.manage \| confirmation.act) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/adapters` | listAdapters | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/accounts` | listAccounts | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/accounts` | createAccount | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/accounts/:id` | updateAccount | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/accounts/:id/test-connection` | testAccountConnection | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/shipping/ensure-internal` | ensureInternal | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/shipping/accounts/:id/activate` | activateAccount | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/shipping/accounts/:id/deactivate-preview` | deactivatePreview | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/shipping/accounts/:id/deactivate` | deactivateAccount | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/shipping/assignment-rules` | listAssignmentRules | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/assignment-rules` | createAssignmentRule | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PUT | `/shipping/assignment-rules/reorder` | reorderAssignmentRules | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| PATCH | `/shipping/assignment-rules/:id` | updateAssignmentRule | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| DELETE | `/shipping/assignment-rules/:id` | deleteAssignmentRule | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/shipping/tariffs` | getTariff | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/tariffs` | publishTariff | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| GET | `/shipping/tariffs/default-fee` | defaultManualFee | RequirePermission(delivery.view \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/tariffs/estimates` | tariffEstimates | RequirePermission(delivery.view \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/costs/discrepancies` | costDiscrepancies | RequirePermission(delivery.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/orders/:orderId/costs` | patchOrderCosts | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN) |
| POST | `/shipping/sync` | sync | RequirePermission(delivery.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/prepare/prerequisites` | preparePrerequisites | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/prepare` | prepare | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/prepare/jobs/:id` | prepareJob | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/prepare/jobs/:id/cancel` | cancelPrepareJob | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/prepare/jobs/:id/retry-failed` | retryPrepareJob | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/prepare/status` | prepareStatus | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/prepare/pdf` | preparePdf | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/scan/verify` | scanVerify | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/scan/returns/verify` | scanReturnsVerify | RequirePermission(delivery.manage \| orders.manage \| returns.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/scan/returns/receive` | scanReturnsReceive | RequirePermission(delivery.manage \| orders.manage \| returns.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/scan/batch` | scanBatch | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/mark-packed` | markPacked | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/cancel/:orderId` | cancel | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/orders/:orderId/carrier-preview` | orderCarrierPreview | RequirePermission(confirmation.act \| delivery.view \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/orders/carrier` | changeOrdersCarrier | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/print-jobs/labels` | createLabelsPrintJob | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/print-jobs/labels-pdf` | createLabelsPdf | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/print-jobs/picking` | createPickingPrintJob | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/labels/print` | printLabels | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/labels/mark-printed` | markPrinted | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/print-jobs/html-pdf` | htmlToPdf | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/picking-list` | pickingList | RequirePermission(delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/manifests` | listManifests | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/manifests/unassigned-orders` | unmanifestedOrders | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/manifests` | createManifest | RequirePermission(manifests.create) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| PATCH | `/shipping/manifests/:id` | patchManifest | RequirePermission(manifests.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/manifests/:id` | getManifest | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/manifests/:id/items` | addManifestItem | RequirePermission(manifests.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/lots` | listLots | RequirePermission(delivery.view \| orders.view \| manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/lots/:id` | getLot | RequirePermission(delivery.view \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/lots/:id/parcels` | lotParcels | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/lots/:id/bordereau` | lotManifest | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/lots/:id/hand-over` | handOverLot | RequirePermission(manifests.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/expedition-jobs/:jobId` | expeditionJob | RequirePermission(manifests.view \| delivery.manage \| orders.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/lots/:id/manifest-pdf` | lotManifestPdfJob | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/expedition-jobs/:jobId/pdf` | expeditionJobPdf | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/lots/:id/remove` | removeFromLot | RequirePermission(manifests.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/lots/:id/verify-contents` | verifyLotContents | RequirePermission(manifests.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| POST | `/shipping/manifests/:id/validate` | validateManifest | RequirePermission(manifests.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/manifests/:id/print-data` | manifestPrintData | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/manifests/:id/pdf` | manifestPdf | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/manifests-pdf` | manifestsPdf | RequirePermission(manifests.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
| GET | `/shipping/ready-filter` | readyFilter | RequirePermission(manifests.view \| orders.view) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) |
### `backend/src/support/bug-reports.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/support/bug-reports/file` | file | Public (no JWT) |
| POST | `/support/bug-reports` | FileFieldsInterceptor | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) — no permission key |
### `backend/src/support/platform-bug-reports.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| POST | `/platform/bug-reports` | FileFieldsInterceptor | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| GET | `/platform/bug-reports` | list | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| GET | `/platform/bug-reports/:idOrRef` | get | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| PATCH | `/platform/bug-reports/:idOrRef` | update | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
| POST | `/platform/bug-reports/:idOrRef/notes` | addNote | PlatformRoles(SUPER_ADMIN \| PLATFORM_ADMIN) |
### `backend/src/team/team.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/team` | list | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/invitations` | invite | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/employees` | createEmployee | RequirePermission(users.manage \| wms.handouts.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER\|PREPARATEUR) ; handler: handler uses MembershipRole for authz |
| PATCH | `/team/members/:membershipId` | updateEmployee | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| DELETE | `/team/invitations/:id` | revoke | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/team/invitations/preview` | previewInvitation | Public (no JWT) |
| POST | `/team/invitations/accept` | accept | Public (no JWT) |
| POST | `/team/heartbeat` | heartbeat | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) — no permission key |
| GET | `/team/my-access` | myAccess | none (JWT + tenant; no permission key) |
| GET | `/team/users` | users | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/invitations/:id/resend` | resend | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| DELETE | `/team/members/:membershipId` | removeMember | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/members/:membershipId/reset-password` | resetPassword | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/members/:membershipId/grant-access` | grantAccess | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/team/members/:membershipId/availability` | availability | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/team/members/:membershipId/stores` | stores | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) ; handler: inline membershipRole check, handler uses MembershipRole for authz |
| PATCH | `/team/members/:membershipId/backups` | backups | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/team/work-teams` | workTeams | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/work-teams` | createWorkTeam | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/team/work-teams/:id` | updateWorkTeam | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| DELETE | `/team/work-teams/:id` | deleteWorkTeam | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| GET | `/team/presence-settings` | presenceSettings | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/team/presence-settings` | savePresenceSettings | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| PATCH | `/team/:membershipId/role` | updateRole | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/:membershipId/disable` | disable | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
| POST | `/team/:membershipId/enable` | enable | RequirePermission(users.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
### `backend/src/tenant/tenant-company.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/company` | get | TenantRoles(OWNER\|TENANT_ADMIN\|AGENT) — no permission key |
| PATCH | `/company` | patch | RequirePermission(settings.manage) + TenantRoles(OWNER\|TENANT_ADMIN\|AGENT\|COURIER) |
### `backend/src/users/me.controller.ts`

| Method | Path | Handler | Current check |
|---|---|---|---|
| GET | `/users/me/preferences` | getPreferences | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/preferences` | patchPreferences | none (JWT + tenant; no permission key) |
| GET | `/users/me/workspace-appearance` | getWorkspaceAppearance | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/workspace-appearance` | patchWorkspaceAppearance | none (JWT + tenant; no permission key) ; service: OWNER\|TENANT_ADMIN only |
| GET | `/users/me/sidebar-modules` | getSidebarModules | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/sidebar-modules` | patchSidebarModules | none (JWT + tenant; no permission key) ; service: OWNER\|TENANT_ADMIN only |
| PATCH | `/users/me/password` | patchPassword | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/email` | patchEmail | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/profile` | patchProfile | none (JWT + tenant; no permission key) |
| GET | `/users/me/account` | getAccount | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/account/profile` | updateAccountProfile | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/account/avatar` | updateAvatar | none (JWT + tenant; no permission key) |
| POST | `/users/me/account/email/request` | requestEmailChange | none (JWT + tenant; no permission key) |
| POST | `/users/me/account/email/confirm` | confirmEmailChange | Public (no JWT) |
| POST | `/users/me/account/password` | changePassword | none (JWT + tenant; no permission key) |
| GET | `/users/me/security/totp` | totpStatus | none (JWT + tenant; no permission key) |
| POST | `/users/me/security/totp/begin` | beginTotp | none (JWT + tenant; no permission key) |
| POST | `/users/me/security/totp/enable` | enableTotp | none (JWT + tenant; no permission key) |
| POST | `/users/me/security/totp/disable` | disableTotp | none (JWT + tenant; no permission key) |
| POST | `/users/me/security/totp/backup-codes` | regenerateBackupCodes | none (JWT + tenant; no permission key) |
| GET | `/users/me/security/login-history` | loginHistory | none (JWT + tenant; no permission key) |
| GET | `/users/me/security/workspace` | workspaceSecurity | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/security/workspace` | updateWorkspaceSecurity | none (JWT + tenant; no permission key) ; service: OWNER only |
| POST | `/users/me/workspace/leave` | leaveWorkspace | none (JWT + tenant; no permission key) |
| POST | `/users/me/workspace/transfer-ownership` | transferOwnership | none (JWT + tenant; no permission key) ; service: OWNER only |
| GET | `/users/me/notification-preferences` | notificationPreferences | none (JWT + tenant; no permission key) |
| PATCH | `/users/me/notification-preferences` | updateNotificationPreferences | none (JWT + tenant; no permission key) |
| GET | `/users/me/sessions` | listSessions | none (JWT + tenant; no permission key) |
| DELETE | `/users/me/sessions/others` | revokeOtherSessions | none (JWT + tenant; no permission key) |
| DELETE | `/users/me/sessions/:sessionId` | revokeSession | none (JWT + tenant; no permission key) |

## Hard-coded AGENT / PREPARATEUR / COURIER checks

Each row is one source line that contains at least one of those tokens. Role **arrays** used as `@TenantRoles(...)` are checks. Enum definitions, labels, and persisted values are marked in the snippet; they still need a data migration in step 2 when AGENT/PREPARATEUR become MEMBER.

### Backend production (135 lines)

| File:line | Tokens | Proposed step-2 permission | Snippet |
|---|---|---|---|
| `backend/src/activity/activity.controller.ts:32` | AGENT | activity.view (catalogue key exists; API does not use it today) | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/activity/activity.controller.ts:50` | AGENT | activity.view (catalogue key exists; API does not use it today) | `const role = req.user.membershipRole ?? MembershipRole.AGENT` |
| `backend/src/ai/ai-access.service.ts:281` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `role === MembershipRole.AGENT` |
| `backend/src/ai/ai-access.service.ts:326` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `): 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' {` |
| `backend/src/ai/ai-access.service.ts:327` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `const r = String(role ?? 'AGENT').toUpperCase()` |
| `backend/src/ai/ai-access.service.ts:330` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `return 'AGENT'` |
| `backend/src/ai/ai-access.service.ts:364` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `AGENT: this.sanitizeSubject(config.roles.AGENT, MembershipRole.AGENT),` |
| `backend/src/ai/ai-access.service.ts:369` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `teams[id] = this.sanitizePartial(ov, MembershipRole.AGENT)` |
| `backend/src/ai/ai-access.service.ts:374` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `users[id] = this.sanitizePartial(ov, MembershipRole.AGENT)` |
| `backend/src/ai/ai-access.types.ts:40` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `roles: Record<'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT', AiSubjectConfig>` |
| `backend/src/ai/ai-access.types.ts:117` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `AGENT: defaultSubjectForRole(MembershipRole.AGENT),` |
| `backend/src/ai/ai-chat.service.ts:204` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `role: args.role ?? 'AGENT',` |
| `backend/src/ai/ai-tools.service.ts:541` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `actor.scopes.analytics === 'mine' \\|\\| actor.role === MembershipRole.AGENT` |
| `backend/src/ai/ai.controller.ts:57` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `MembershipRole.AGENT,` |
| `backend/src/ai/intents/intents.types.ts:17` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `export type IntentRole = 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT'` |
| `backend/src/analytics/analytics.controller.ts:22` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/analytics/analytics.service.ts:76` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `const restricted = actorRole === 'AGENT'` |
| `backend/src/analytics/analytics.service.ts:132` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `const actorRole = restricted ? 'AGENT' : 'OWNER'` |
| `backend/src/analytics/analytics.service.ts:529` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `restricted ? 'AGENT' : 'OWNER',` |
| `backend/src/analytics/analytics.service.ts:587` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `restricted ? 'AGENT' : 'OWNER',` |
| `backend/src/analytics/analytics.service.ts:667` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `restricted ? 'AGENT' : 'OWNER',` |
| `backend/src/analytics/analytics.service.ts:812` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `restricted ? 'AGENT' : 'OWNER',` |
| `backend/src/analytics/analytics.service.ts:893` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `restricted ? 'AGENT' : 'OWNER',` |
| `backend/src/analytics/analytics.service.ts:1275` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `restricted ? 'AGENT' : 'OWNER',` |
| `backend/src/calendar/calendar.controller.ts:33` | AGENT | No step-2 key. Propose calendar as any authenticated MEMBER; holidays → settings.manage. Review. | `MembershipRole.AGENT,` |
| `backend/src/calendar/calendar.controller.ts:34` | PREPARATEUR | No step-2 key. Propose calendar as any authenticated MEMBER; holidays → settings.manage. Review. | `MembershipRole.PREPARATEUR,` |
| `backend/src/calendar/calendar.service.ts:149` | AGENT | No step-2 key. Propose calendar as any authenticated MEMBER; holidays → settings.manage. Review. | `!isAdmin && input.actorRole === MembershipRole.AGENT` |
| `backend/src/calendar/calendar.service.ts:342` | PREPARATEUR | No step-2 key. Propose calendar as any authenticated MEMBER; holidays → settings.manage. Review. | `if (!isAdmin && input.actorRole === MembershipRole.PREPARATEUR) {` |
| `backend/src/common/guards/tenant-permission.guard.ts:71` | PREPARATEUR | Remove PREPARATEUR implicit inventory.adjust / wms.*; use profile keys only | `membership.role === MembershipRole.PREPARATEUR &&` |
| `backend/src/confirmation/agent-score.service.ts:181` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `role: { in: [MembershipRole.AGENT, MembershipRole.TENANT_ADMIN, MembershipRole.OWNER] },` |
| `backend/src/confirmation/confirmation-claim.service.ts:1468` | AGENT | Persisted assignment target AGENT → MEMBER user id; reassign uses confirmation.reassign | `if (rule.targetType === 'AGENT') {` |
| `backend/src/confirmation/confirmation-supervisor.service.ts:55` | AGENT | confirmation.supervise / confirmation.reassign | `role: { in: [MembershipRole.AGENT, MembershipRole.TENANT_ADMIN, MembershipRole.OWNER] },` |
| `backend/src/confirmation/confirmation-supervisor.service.ts:368` | AGENT | confirmation.supervise / confirmation.reassign | `targetType: 'AGENT' \\| 'TEAM' \\| 'POOL'` |
| `backend/src/confirmation/confirmation.controller.ts:49` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/confirmation/confirmation.controller.ts:614` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `targetType: 'AGENT' \\| 'TEAM' \\| 'POOL'` |
| `backend/src/confirmation/confirmation.service.ts:613` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `const hideQueueSize = membership.role === MembershipRole.AGENT` |
| `backend/src/confirmation/confirmation.service.ts:739` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `if (opts?.membershipRole === MembershipRole.AGENT) {` |
| `backend/src/confirmation/confirmation.service.ts:1209` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `const hideQueueSize = membership.role === MembershipRole.AGENT` |
| `backend/src/confirmation/upsell-points.controller.ts:43` | AGENT | confirmation.view (own points); team → points.view_team | `MembershipRole.AGENT,` |
| `backend/src/confirmation/upsell-points.service.ts:48` | AGENT | confirmation.view (own points); team → points.view_team | `const raw = Array.isArray(row.earningRoles) ? row.earningRoles : ['AGENT']` |
| `backend/src/confirmation/upsell-points.service.ts:50` | AGENT | confirmation.view (own points); team → points.view_team | `MembershipRole.AGENT,` |
| `backend/src/confirmation/upsell-points.service.ts:57` | AGENT | confirmation.view (own points); team → points.view_team | `return roles.length ? roles : [MembershipRole.AGENT]` |
| `backend/src/confirmation/upsell-points.service.ts:99` | AGENT | confirmation.view (own points); team → points.view_team | `earningRoles: [MembershipRole.AGENT],` |
| `backend/src/dashboard/dashboard.controller.ts:25` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/dashboard/dashboard.service.ts:426` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `const restricted = args.actorRole === 'AGENT'` |
| `backend/src/dashboard/dashboard.service.ts:440` | AGENT | analytics.view; costs → orders.view_costs; AGENT-own-only → confirmation.view_assigned / orders.view_assigned | `const restricted = args.actorRole === 'AGENT'` |
| `backend/src/fulfillment/carrier-stage-mapping.controller.ts:32` | AGENT, COURIER | shipping.settings / shipping.dispatch / integrations.manage | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/fulfillment/shipper/shipper.controller.ts:27` | AGENT, COURIER | shipping.settings / shipping.dispatch / integrations.manage | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/geo/geo.controller.ts:34` | AGENT | any authenticated member (lookup); no dedicated key needed | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT)` |
| `backend/src/inventory/inventory-settings.service.ts:700` | AGENT | settings.manage or inventory.adjust (AGENT currently blocked in service) | `if (role === MembershipRole.AGENT) {` |
| `backend/src/inventory/inventory.controller.ts:80` | AGENT | inventory.view / inventory.adjust / inventory.receive / wms.* (drop role lists) | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/inventory/inventory.controller.ts:87` | AGENT | inventory.view / inventory.adjust / inventory.receive / wms.* (drop role lists) | `MembershipRole.AGENT,` |
| `backend/src/inventory/inventory.controller.ts:88` | PREPARATEUR | inventory.view / inventory.adjust / inventory.receive / wms.* (drop role lists) | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/inventory.controller.ts:93` | PREPARATEUR | inventory.view / inventory.adjust / inventory.receive / wms.* (drop role lists) | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/offers.controller.ts:18` | AGENT | products.view / confirmation.act | `const ROLES = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/inventory/products.service.ts:927` | AGENT | products.manage (AGENT ban on edit/archive/link); costPrice read → orders.view_costs | `if (role === MembershipRole.AGENT) {` |
| `backend/src/inventory/products.service.ts:984` | AGENT | products.manage (AGENT ban on edit/archive/link); costPrice read → orders.view_costs | `if (role === MembershipRole.AGENT) {` |
| `backend/src/inventory/products.service.ts:1388` | AGENT | products.manage (AGENT ban on edit/archive/link); costPrice read → orders.view_costs | `if (role === MembershipRole.AGENT) {` |
| `backend/src/inventory/products.service.ts:1475` | AGENT | products.manage (AGENT ban on edit/archive/link); costPrice read → orders.view_costs | `if (role === MembershipRole.AGENT) {` |
| `backend/src/inventory/products.service.ts:2913` | AGENT | products.manage (AGENT ban on edit/archive/link); costPrice read → orders.view_costs | `if (args.role === MembershipRole.AGENT) {` |
| `backend/src/inventory/products.service.ts:2952` | AGENT | products.manage (AGENT ban on edit/archive/link); costPrice read → orders.view_costs | `if (args.role === MembershipRole.AGENT) {` |
| `backend/src/inventory/warehouse-access.service.ts:153` | COURIER | wms.* station keys + wms.all_warehouses (drop PREPARATEUR implicit grant) | `role: { notIn: [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.COURIER] },` |
| `backend/src/inventory/warehouse-access.service.ts:181` | PREPARATEUR | wms.* station keys + wms.all_warehouses (drop PREPARATEUR implicit grant) | `const doesWms = m.role === MembershipRole.PREPARATEUR \\|\\| [...keys].some((k) => k.startsWith('wms.'))` |
| `backend/src/inventory/wms-disable.service.ts:33` | AGENT | settings.manage (AGENT currently forbidden) | `if (role === MembershipRole.AGENT) throw new ForbiddenException(apiMessage('inventory.ownerAdminOnly'))` |
| `backend/src/inventory/wms-etiquetage.controller.ts:30` | AGENT | parcels.label | `MembershipRole.AGENT,` |
| `backend/src/inventory/wms-etiquetage.controller.ts:31` | PREPARATEUR | parcels.label | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/wms-handout.controller.ts:41` | AGENT | handouts.work | `MembershipRole.AGENT,` |
| `backend/src/inventory/wms-handout.controller.ts:42` | PREPARATEUR | handouts.work | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/wms-handout.service.ts:2045` | PREPARATEUR, AGENT | handouts.work | `role: { in: [MembershipRole.PREPARATEUR, MembershipRole.AGENT, MembershipRole.TENANT_ADMIN, MembershipRole.OWNER] },` |
| `backend/src/inventory/wms-handout.service.ts:2061` | PREPARATEUR | handouts.work | `worker: m.role === MembershipRole.PREPARATEUR \\|\\| staffOnly,` |
| `backend/src/inventory/wms-pick-board.ts:10` | PREPARATEUR | wms.* station keys + wms.all_warehouses (drop PREPARATEUR implicit grant) | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/wms-structure.controller.ts:27` | AGENT | wms.view / wms.layout | `MembershipRole.AGENT,` |
| `backend/src/inventory/wms-structure.controller.ts:28` | PREPARATEUR | wms.view / wms.layout | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/wms-team.controller.ts:21` | AGENT | wms.* station keys + wms.all_warehouses (drop PREPARATEUR implicit grant) | `MembershipRole.AGENT,` |
| `backend/src/inventory/wms-team.controller.ts:22` | PREPARATEUR | wms.* station keys + wms.all_warehouses (drop PREPARATEUR implicit grant) | `MembershipRole.PREPARATEUR,` |
| `backend/src/inventory/wms-team.service.ts:707` | PREPARATEUR | wms.* station keys + wms.all_warehouses (drop PREPARATEUR implicit grant) | `where: { tenantId, disabledAt: null, role: MembershipRole.PREPARATEUR },` |
| `backend/src/mobile/mobile.controller.ts:56` | AGENT | Same permission as the matching merchant module; COURIER stays courier-app role | `MembershipRole.AGENT,` |
| `backend/src/mobile/mobile.controller.ts:57` | PREPARATEUR | Same permission as the matching merchant module; COURIER stays courier-app role | `MembershipRole.PREPARATEUR,` |
| `backend/src/orders/lead-import.controller.ts:19` | AGENT | leads.import | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/orders/order-transition.types.ts:44` | AGENT, COURIER, PREPARATEUR | orders.view / orders.manage; cancel → orders.cancel; carrier → orders.change_carrier | `actorRole?: 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' \\| 'COURIER' \\| 'PREPARATEUR' \\| null` |
| `backend/src/orders/order-workflow.controller.ts:18` | AGENT, COURIER | orders.settings / orders.view | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER] as const` |
| `backend/src/orders/orders.controller.ts:40` | AGENT | orders.view / orders.manage; cancel → orders.cancel; carrier → orders.change_carrier | `MembershipRole.AGENT,` |
| `backend/src/orders/shipping-fee-edit.ts:8` | AGENT | orders.edit_delivery_fee | `if (role === MembershipRole.AGENT \\|\\| role === 'AGENT') {` |
| `backend/src/pos/pos.controller.ts:34` | AGENT | pos.sell / pos.settings / pos.cancel (already keyed; drop AGENT role gate) | `MembershipRole.AGENT,` |
| `backend/src/pos/pos.service.ts:531` | AGENT, COURIER, PREPARATEUR | pos.sell / pos.settings / pos.cancel (already keyed; drop AGENT role gate) | `actorRole: (actor.role as 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' \\| 'COURIER' \\| 'PREPARATEUR' \\| null) ?? null,` |
| `backend/src/pos/pos.service.ts:736` | AGENT, COURIER, PREPARATEUR | pos.sell / pos.settings / pos.cancel (already keyed; drop AGENT role gate) | `actorRole: (actor.role as 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' \\| 'COURIER' \\| 'PREPARATEUR' \\| null) ?? null,` |
| `backend/src/sales-channels/sales-channels.controller.ts:18` | AGENT | integrations.manage (API keys OWNER-only in step 2) | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/scan/scan-resolve.service.ts:130` | COURIER | Keep COURIER app role (not a tenant permission). | `if (args.role === MembershipRole.COURIER) {` |
| `backend/src/scan/scan-resolve.service.ts:229` | COURIER | Keep COURIER app role (not a tenant permission). | `if (role === MembershipRole.COURIER) {` |
| `backend/src/scan/scan.controller.ts:39` | AGENT | shipping.dispatch or wms.pack depending on scan context | `MembershipRole.AGENT,` |
| `backend/src/scan/scan.controller.ts:40` | COURIER | Keep COURIER app role (not a tenant permission). | `MembershipRole.COURIER,` |
| `backend/src/scan/scan.controller.ts:82` | COURIER | Keep COURIER app role (not a tenant permission). | `req.user.membershipRole !== MembershipRole.COURIER` |
| `backend/src/scan/scan.controller.ts:94` | COURIER | Keep COURIER app role (not a tenant permission). | `req.user.membershipRole !== MembershipRole.COURIER` |
| `backend/src/scan/scan.controller.ts:131` | AGENT | shipping.dispatch or wms.pack depending on scan context | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT)` |
| `backend/src/shipping/intigo/intigo.controller.ts:33` | AGENT | shipping.settings / shipping.dispatch / integrations.manage | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/shipping/scan-dispatch.controller.ts:33` | AGENT | shipping.dispatch (drop AGENT/PREPARATEUR role list) | `MembershipRole.AGENT,` |
| `backend/src/shipping/scan-dispatch.controller.ts:34` | PREPARATEUR | shipping.dispatch (drop AGENT/PREPARATEUR role list) | `MembershipRole.PREPARATEUR,` |
| `backend/src/shipping/shipping.controller.ts:80` | AGENT | shipping.settings / shipping.dispatch / integrations.manage | `const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const` |
| `backend/src/support/bug-reports.controller.ts:38` | AGENT | any authenticated member (support); drop role list | `MembershipRole.AGENT,` |
| `backend/src/support/bug-reports.controller.ts:39` | COURIER | any authenticated member (support); drop role list | `MembershipRole.COURIER,` |
| `backend/src/team/team.controller.ts:52` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:62` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:79` | AGENT | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `MembershipRole.AGENT,` |
| `backend/src/team/team.controller.ts:80` | COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `MembershipRole.COURIER,` |
| `backend/src/team/team.controller.ts:81` | PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `MembershipRole.PREPARATEUR,` |
| `backend/src/team/team.controller.ts:94` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:108` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:130` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:133` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:148` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:158` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:168` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:178` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:192` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:206` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:220` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:238` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:252` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:262` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:282` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:307` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:317` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:327` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:343` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:357` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.controller.ts:367` | AGENT, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |
| `backend/src/team/team.service.ts:717` | AGENT | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `MembershipRole.AGENT,` |
| `backend/src/team/team.service.ts:718` | PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `MembershipRole.PREPARATEUR,` |
| `backend/src/team/team.service.ts:719` | COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `MembershipRole.COURIER,` |
| `backend/src/team/team.service.ts:811` | AGENT, PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `const role = input.role ?? (hasLogin ? MembershipRole.AGENT : MembershipRole.PREPARATEUR)` |
| `backend/src/team/team.service.ts:815` | PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `} else if (hasLogin \\|\\| role !== MembershipRole.PREPARATEUR) {` |
| `backend/src/team/team.service.ts:818` | PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `if (!hasLogin && role !== MembershipRole.PREPARATEUR) throw new BadRequestException(apiMessage('team.passwordTooShort'))` |
| `backend/src/team/team.service.ts:824` | PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `if (hasLogin && role !== MembershipRole.PREPARATEUR && !teamIds.length) {` |
| `backend/src/tenant/tenant-company.controller.ts:32` | AGENT | GET: any member; PATCH: settings.manage (drop AGENT/COURIER role list) | `MembershipRole.AGENT,` |
| `backend/src/tenant/tenant-company.controller.ts:40` | AGENT, COURIER | GET: any member; PATCH: settings.manage (drop AGENT/COURIER role list) | `@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)` |

### Merchant production (64 lines)

| File:line | Tokens | Proposed step-2 permission | Snippet |
|---|---|---|---|
| `merchant-app/src/auth/access.ts:30` | PREPARATEUR | Land by first allowed permission, not AGENT/PREPARATEUR role | `if (user?.membershipRole === 'PREPARATEUR') return '/app/wms/preparation'` |
| `merchant-app/src/auth/access.ts:31` | AGENT | Land by first allowed permission, not AGENT/PREPARATEUR role | `if (user?.membershipRole === 'AGENT') return '/app/orders/confirmation'` |
| `merchant-app/src/auth/types.ts:15` | AGENT, COURIER, PREPARATEUR | Type/storage: migrate AGENT\|PREPARATEUR → MEMBER; keep COURIER | `export type MembershipRole = 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' \\| 'COURIER' \\| 'PREPARATEUR'` |
| `merchant-app/src/components/PermissionGate.tsx:28` | PREPARATEUR | Remove PREPARATEUR implicit inventory.adjust / wms.*; use profile keys only | `user?.membershipRole === 'PREPARATEUR' &&` |
| `merchant-app/src/components/ask-ai/ask-ai-suggestions.ts:30` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `roles?: Array<'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT'>` |
| `merchant-app/src/components/layout/AppShell.tsx:394` | PREPARATEUR | Drive shell from permissions / profile, not PREPARATEUR or AGENT role | `user?.membershipRole === 'PREPARATEUR' &&` |
| `merchant-app/src/components/layout/AppShell.tsx:411` | PREPARATEUR | Drive shell from permissions / profile, not PREPARATEUR or AGENT role | `const isPreparateur = user?.membershipRole === 'PREPARATEUR'` |
| `merchant-app/src/components/layout/AppShell.tsx:474` | AGENT | Drive shell from permissions / profile, not PREPARATEUR or AGENT role | `user?.membershipRole !== 'AGENT' &&` |
| `merchant-app/src/lib/ai-access-resolve.ts:7` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `export function aiRoleKey(role: string): 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' {` |
| `merchant-app/src/lib/ai-access-resolve.ts:11` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `return 'AGENT'` |
| `merchant-app/src/lib/app-landing.ts:15` | PREPARATEUR | Land by first allowed permission, not AGENT/PREPARATEUR role | `if (role === 'PREPARATEUR') return '/app/wms/preparation'` |
| `merchant-app/src/lib/app-landing.ts:16` | AGENT | Land by first allowed permission, not AGENT/PREPARATEUR role | `if (role === 'AGENT') return '/app/orders/confirmation'` |
| `merchant-app/src/lib/hr-mock-access.ts:51` | AGENT | hr.view / hr.manage | `role: 'AGENT',` |
| `merchant-app/src/lib/hr-mock-access.ts:65` | AGENT | hr.view / hr.manage | `role: 'AGENT',` |
| `merchant-app/src/lib/hr-mock-access.ts:79` | COURIER | hr.view / hr.manage | `role: 'COURIER',` |
| `merchant-app/src/lib/hr-mock-access.ts:107` | PREPARATEUR | hr.view / hr.manage | `role: 'PREPARATEUR',` |
| `merchant-app/src/lib/hr-mock-access.ts:121` | AGENT | hr.view / hr.manage | `role: 'AGENT',` |
| `merchant-app/src/lib/hr-mock-access.ts:195` | AGENT | hr.view / hr.manage | `case 'AGENT':` |
| `merchant-app/src/lib/hr-mock-access.ts:196` | AGENT | hr.view / hr.manage | `return 'AGENT'` |
| `merchant-app/src/lib/hr-mock-access.ts:197` | PREPARATEUR | hr.view / hr.manage | `case 'PREPARATEUR':` |
| `merchant-app/src/lib/hr-mock-access.ts:198` | PREPARATEUR | hr.view / hr.manage | `return 'PREPARATEUR'` |
| `merchant-app/src/lib/hr-mock-access.ts:199` | COURIER | hr.view / hr.manage | `case 'COURIER':` |
| `merchant-app/src/lib/hr-mock-access.ts:200` | COURIER | hr.view / hr.manage | `return 'COURIER'` |
| `merchant-app/src/lib/hr-types.ts:55` | AGENT, PREPARATEUR, COURIER | hr.view / hr.manage | `export type HrAppAccessRole = 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' \\| 'PREPARATEUR' \\| 'COURIER'` |
| `merchant-app/src/lib/storage-registry.ts:87` | AGENT, COURIER, PREPARATEUR | Type/storage: migrate AGENT\|PREPARATEUR → MEMBER; keep COURIER | `.enum(['OWNER', 'TENANT_ADMIN', 'AGENT', 'COURIER', 'PREPARATEUR'])` |
| `merchant-app/src/lib/upsell-points-api.ts:3` | AGENT | points.settings (earning roles become profile/permission, not AGENT) | `export type UpsellEarningRole = 'AGENT' \\| 'OWNER' \\| 'TENANT_ADMIN'` |
| `merchant-app/src/pages/home/HomePage.tsx:138` | PREPARATEUR | Drive shell from permissions / profile, not PREPARATEUR or AGENT role | `user?.membershipRole === 'PREPARATEUR'` |
| `merchant-app/src/pages/home/HomePage.tsx:140` | AGENT | Drive shell from permissions / profile, not PREPARATEUR or AGENT role | `: user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/hr/HrEmployeeAccessCard.tsx:41` | AGENT | hr.view / hr.manage | `'AGENT',` |
| `merchant-app/src/pages/hr/HrEmployeeAccessCard.tsx:42` | PREPARATEUR | hr.view / hr.manage | `'PREPARATEUR',` |
| `merchant-app/src/pages/hr/HrEmployeeAccessCard.tsx:43` | COURIER | hr.view / hr.manage | `'COURIER',` |
| `merchant-app/src/pages/hr/HrEmployeeAccessCard.tsx:152` | AGENT | hr.view / hr.manage | `const [inviteRole, setInviteRole] = useState<Exclude<HrAppAccessRole, 'OWNER'>>('AGENT')` |
| `merchant-app/src/pages/hr/HrEmployeeAccessCard.tsx:186` | AGENT | hr.view / hr.manage | `setInviteRole(role && role !== 'OWNER' ? role : 'AGENT')` |
| `merchant-app/src/pages/hr/HrSettingsPage.tsx:73` | AGENT, PREPARATEUR, COURIER | hr.view / hr.manage | `const ACCESS_ROLES: HrAppAccessRole[] = ['OWNER', 'TENANT_ADMIN', 'AGENT', 'PREPARATEUR', 'COURIER']` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:1073` | AGENT | orders.edit_delivery_fee | `const canEditCustomerFee = user?.membershipRole !== 'AGENT'` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:2818` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `const hideQueueSize = user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:2829` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `{user?.membershipRole === 'AGENT' ? (` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:2973` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:2985` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:3121` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/orders/ConfirmationQueuePage.tsx:3133` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/orders/CreateOrderDialog.tsx:68` | AGENT | orders.edit_delivery_fee | `const canEditCustomerFee = user?.membershipRole !== 'AGENT'` |
| `merchant-app/src/pages/orders/confirmation-priority-criteria.tsx:464` | AGENT | confirmation.view / confirmation.act (supervise → confirmation.supervise) | `{readOnly && user?.membershipRole === 'AGENT' ? (` |
| `merchant-app/src/pages/orders/order-actions.ts:715` | AGENT | orders.view / orders.manage; cancel → orders.cancel; carrier → orders.change_carrier | `const role: MembershipRole = args.canManage ? 'OWNER' : 'AGENT'` |
| `merchant-app/src/pages/products/StockWorkspacePage.tsx:28` | PREPARATEUR | inventory.view / wms.counts (drop PREPARATEUR bypass) | `const canView = can('inventory.view') \\|\\| user?.membershipRole === 'PREPARATEUR'` |
| `merchant-app/src/pages/products/StockWorkspacePage.tsx:29` | PREPARATEUR | inventory.view / wms.counts (drop PREPARATEUR bypass) | `const canCount = can('wms.counts') \\|\\| can('inventory.adjust') \\|\\| user?.membershipRole === 'PREPARATEUR'` |
| `merchant-app/src/pages/settings/SettingsActivityPage.tsx:134` | AGENT | activity.view (catalogue key exists; API does not use it today) | `const isAgent = user?.membershipRole === 'AGENT'` |
| `merchant-app/src/pages/settings/SettingsAiAccessPage.tsx:40` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `type RoleKey = 'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT'` |
| `merchant-app/src/pages/settings/SettingsAiAccessPage.tsx:183` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `const [roleTab, setRoleTab] = useState<RoleKey>('AGENT')` |
| `merchant-app/src/pages/settings/SettingsAiAccessPage.tsx:269` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `m.role === 'OWNER' \\|\\| m.role === 'TENANT_ADMIN' ? m.role : 'AGENT'` |
| `merchant-app/src/pages/settings/SettingsAiAccessPage.tsx:302` | AGENT | No dedicated AI permission today; propose settings.manage or users.manage for access-config; chat stays any member with AI enabled | `const roleKey = m.role === 'OWNER' \\|\\| m.role === 'TENANT_ADMIN' ? m.role : 'AGENT'` |
| `merchant-app/src/pages/settings/SettingsNotificationsPage.tsx:25` | AGENT, COURIER | Account self-service; drop role literals used as defaults | `roles: Array<'OWNER' \\| 'TENANT_ADMIN' \\| 'AGENT' \\| 'COURIER'> \\| 'all'` |
| `merchant-app/src/pages/settings/SettingsNotificationsPage.tsx:47` | AGENT | Account self-service; drop role literals used as defaults | `const role = user?.membershipRole ?? 'AGENT'` |
| `merchant-app/src/pages/settings/SettingsProfilePage.tsx:327` | COURIER | Account self-service; drop role literals used as defaults | `: account.membershipRole === 'COURIER'` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:152` | AGENT, PREPARATEUR, COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `type EmployeeRole = 'AGENT' \\| 'PREPARATEUR' \\| 'COURIER' \\| 'TENANT_ADMIN'` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:155` | AGENT | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `{ value: 'AGENT', label: 'settings.employee.role.agent' },` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:156` | PREPARATEUR | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `{ value: 'PREPARATEUR', label: 'settings.employee.role.preparateur' },` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:157` | COURIER | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `{ value: 'COURIER', label: 'settings.employee.role.courier' },` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:671` | AGENT | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `const [newRole, setNewRole] = useState<EmployeeRole>('AGENT')` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:699` | AGENT | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `setNewRole('AGENT')` |
| `merchant-app/src/pages/settings/SettingsUsersPage.tsx:813` | AGENT | users.manage / users.manage_team (invite MEMBER; OWNER-only manage admins) | `? 'AGENT'` |
| `merchant-app/src/pages/settings/UpsellPointsSettingsSection.tsx:45` | AGENT | points.settings (earning roles become profile/permission, not AGENT) | `const ROLE_OPTIONS: UpsellEarningRole[] = ['AGENT', 'TENANT_ADMIN', 'OWNER']` |
| `merchant-app/src/pages/settings/UpsellPointsSettingsSection.tsx:1291` | AGENT | points.settings (earning roles become profile/permission, not AGENT) | `role === 'AGENT'` |
| `merchant-app/src/pages/wms/handouts/HandoutOpenDialog.tsx:696` | PREPARATEUR | handouts.work | `role: 'PREPARATEUR',` |

### backend/scripts (5 lines, not runtime API)

| File:line | Tokens | Snippet |
|---|---|---|
| `backend/scripts/confirmation-load-40.ts:242` | AGENT | `membershipRole: MembershipRole.AGENT,` |
| `backend/scripts/confirmation-load-40.ts:317` | AGENT | `update: { role: MembershipRole.AGENT, disabledAt: null },` |
| `backend/scripts/confirmation-load-40.ts:318` | AGENT | `create: { userId: user.id, tenantId: tenant.id, role: MembershipRole.AGENT },` |
| `backend/scripts/seed-wms-demo.ts:76` | PREPARATEUR | `update: { role: MembershipRole.PREPARATEUR, disabledAt: null },` |
| `backend/scripts/seed-wms-demo.ts:77` | PREPARATEUR | `create: { userId: prep.id, tenantId: tenant.id, role: MembershipRole.PREPARATEUR },` |

Tests/specs omitted from the mapping tables: 126 backend + 38 merchant lines. They will need updates in step 2.

## Implicit grants and bypasses to remove in step 2

1. `TenantPermissionGuard` OWNER/TENANT_ADMIN full bypass.
2. `TenantPermissionGuard` PREPARATEUR implicit inventory + WMS keys, including `inventory.adjust`.
3. `PermissionGate` PREPARATEUR bypass (`wms.*` and inventory.view/adjust).
4. `@TenantRoles` lists that encode job (AGENT vs PREPARATEUR vs COURIER) instead of permissions.
5. Service checks: free orders, skip confirmation, shipping-fee AGENT ban, lead-import `assertManager`, calendar `isAdmin`, products cost visibility, analytics AGENT scoping.
6. UI role helpers: `homePathForUser`, `canManageApps`, `canManageTeam`, `canViewHrPayroll`, `canSeeSettingsPoints`.

## Step 2 notes for review (not implemented)

- Profile matrix was referenced as “paste the table from Claude” and was **not** included in the request. Step 2 cannot apply profiles until that matrix is provided.
- Calendar has no proposed key in the step-2 list.
- `handouts.manage` vs existing `wms.handouts.manage`: rename vs alias needs a decision.
- COURIER stays a base role for the courier app; merchant shipping scan still needs `shipping.dispatch`.
- HR has no backend module yet; `hr.*` / `payroll.*` will gate UI until APIs exist.
- Lead-import is uncommitted and waiting on its own migration OK; audit lists it as WIP.
- Data migration AGENT/PREPARATEUR → MEMBER + profile belongs in `migrations_pending/` and must be shown before apply.

**Stop.** Step 2 starts only after review of this document.
