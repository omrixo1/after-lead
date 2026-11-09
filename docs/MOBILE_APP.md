# After Lead Staff — application Android

> Préparation backend + `@afterlead/shared` livrée. **Pas d’app mobile dans ce repo pour l’instant.**
> Toute nouvelle feature métier staff doit rester API-first (`/v1/...`) et partager types / i18n via `packages/shared`.

## Scope

App **React Native + Expo (TypeScript)** pour le personnel entrepôt et call-center :

| Domaine | Capacités |
|---------|-----------|
| Entrepôt | Putaway, pick (FIFO / waves), pack, move, étiquettes, inventaire / cycle counts, réceptions |
| Expédition | Lots, scan pickup (QR lot + commande) |
| Confirmation | File d’appels, outcomes, métadonnées d’appel (durée réelle) |
| Hors scope mobile | Finance, analytique managers, réglages workspace complets, admin plateforme |

Le **web** reste l’outil managers (OWNER / TENANT_ADMIN) : supervision, réglages, reporting.

## Rôles → écrans cibles

| Rôle | Écrans |
|------|--------|
| **PREPARATEUR** | Accueil tâches, Putaway, Pick, Pack, Move, Labels, inventaire |
| **AGENT** | File confirmation, Mes points, scan commande (lecture) |
| **OWNER / TENANT_ADMIN** | Même surface staff + révocation appareils membres |

Config dynamique : `GET /v1/app/config` / `GET /v1/app/config/me` (`minAppVersion`, `wmsEnabled`, `lotsEnabled`, …).

## Contrat API (`/v1`)

| Endpoint | Rôle |
|----------|------|
| `POST /v1/auth/login` | Session device + access 15 min + refresh rotatif |
| `POST /v1/auth/refresh` | Rotation refresh (deviceId requis) |
| `POST/DELETE /v1/auth/pin` | PIN app optionnel |
| `GET/DELETE /v1/auth/devices` | Liste / révocation mes appareils (Sécurité) |
| `DELETE /v1/staff/:userId/devices/:sessionId` | Révocation manager |
| `POST /v1/scan/resolve` | Resolve unifié (+ `Idempotency-Key`) |
| `POST /v1/sync/mutations` | Mutations offline (`clientId` + timestamp) |
| `GET /v1/sync/tasks?cursor=` | Delta « mes tâches » |
| `POST/DELETE /v1/push/register` | Token FCM |
| `POST /v1/confirmation/call-meta` | Durée / hash numéro / outcome |
| `GET /v1/app/config` | Version min + feature flags |

Permissions = mêmes clés que le web (`TenantPermissionGuard`).  
Mutations scan / confirm / outcome / sync : header **`Idempotency-Key`**.

Headers utiles : `Authorization`, `Idempotency-Key`, `X-Device-Id`, `X-Client-Id`, `X-App-Version`.

## Offline

1. Chaque mutation porte `clientId` (stable) + `clientTimestamp`.
2. Le serveur valide l’état courant ; conflits typés : `ORDER_ALREADY_SHIPPED`, `LOCATION_EMPTY`, …
3. Rejeu avec le même `clientId` / idempotency key → réponse mémorisée.
4. `GET /v1/sync/tasks` avance un curseur opaque (ISO `updatedAt`).

## Auth & sécurité

- Access JWT court (15 min) ; refresh rotatif lié à `AuthSession.clientKind=mobile` + `deviceId`.
- `tokenVersion` : forcé logout si rôle / mot de passe / disable.
- PIN bcrypt optionnel (`User.mobilePinHash`).
- Révocation : Réglages → Sécurité (sessions) + managers via `/v1/staff/.../devices/...`.
- Turnstile optionnel sur login mobile (si token fourni).

## Warehouse structure (WMS, default)

The web replaced the graphical plan with the form-based **Structure** (Zone › Aisle › Rack › Level › Bin, automatic codes such as `A-01-2-03`). Same permissions as the web (`wms.view` / `inventory.view`, staff roles). Shared logic: `@afterlead/shared` → `wms-structure` (naming rule, pick path, putaway choice).

| Endpoint | Use |
|----------|-----|
| `GET /v1/wms/warehouses/:id/structure` | Tree with counts and fill (zones, aisles, racks, levels, bins) |
| `GET /v1/wms/warehouses/:id/locations?areaId&aisle&fill=empty\|partial\|full&q` | Location list; `q` searches code, product, SKU, barcode |
| `GET /v1/wms/warehouses/:id/locations/:locationId` | Bin detail: contents, FIFO layers, recent movements |
| `GET /v1/wms/warehouses/:id/putaway-suggestion?variantId&qty` | Suggested bin (same product → nearest empty in zone) |

Structure edits stay web-only (managers). The legacy layout endpoints below keep working.

## Warehouse layout (WMS floor plan — legacy, behind `WMS_VISUAL_DESIGNER`)

Web managers edit/publish the **storage-only** 2D plan (`wms.layout`) — room outline, Storage areas, racks/bins, structure, and an **Entrance / dock** marker (putaway + pick-path origin). Operational zones (Receiving/QC/Picking/Packing/Shipping/…) stay in the DB enum for existing location rows but are hidden in the designer (converted to Storage area on load). Use the **Live map** for occupancy heatmap, search, bin drawer, pick/putaway overlays, wave pick path. Staff mobile is **view + search + bin drawer**.  
Shared DTOs: `@afterlead/shared` → `warehouse-layout` (+ occupancy types).  

Publish requires ≥1 Entrance/dock. Do **not** publish test layouts on real tenants — use a demo tenant for screenshots.

Web: `GET/POST inventory/wms/warehouses/:id/layout*` including `…/live`, `…/occupancy` (30s cache), `…/search`, `…/bins/:locationId`, `…/stream` (`stock.changed` SSE), `…/picks`, `…/putaway-suggestions`, `…/waves/:waveId/path`.  

Staff: `GET /v1/wms/warehouses/:id/layout/{live,occupancy,search,bins/:locationId}`.

## Scan

`POST /v1/scan/resolve` accepte QR commande / lot / manifeste, code emplacement, barcode / SKU / alias variante, tracking bordereau (via resolve existant).  
Réponse : `entityType` + `allowedActions` (DTO `@afterlead/shared`).

Cible perf : **p95 &lt; 100 ms** (lookups indexés).

## Push

Événements prévus : `order_assigned`, `callback_due`, `pick_wave_assigned`, `putaway_tasks`.  
Préférences : `UserPreference.notifications` JSON (clé événement → `{ push: false }` pour opt-out).  
Envoi FCM HTTP v1 : branché quand `FCM_PROJECT_ID` + `FCM_SERVICE_ACCOUNT_JSON`
(JSON du service account Firebase encodé en base64) sont configurés.
Sans ces variables, le push est un no-op (un seul log d’avertissement).

## Scanners hardware

- Caméra Expo + retour haptique.
- **Zebra / Honeywell DataWedge** : intent broadcast → même pipeline `raw` que la caméra (pas de parsing propriétaire côté UI).
- Douchette clavier HID : champ focus + debounce 1,5 s (comme le web).

## Release

1. Builds internes : **APK** Expo EAS (`preview` profile) pour dépôt MDM / partage direct.
2. **Play Console — Internal testing** pour le cercle restreint.
3. Force update si `appVersion` &lt; `minAppVersion` (`/v1/app/config`).
4. Changelog + smoke `/v1/app/config` + login device sur un tenant staging.

## Package partagé

`packages/shared` (`@afterlead/shared`) : statuts, scan DTOs, money/date, schemas Zod, i18n FR/EN/AR staff, offline types, `STAFF_API_VERSION`.  
Le web importe déjà money depuis ce package.
