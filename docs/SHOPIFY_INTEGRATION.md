# Shopify integration — comportement réel (post-hardening)

> Ports : app marchand `:3003`, admin `:3004`, API défaut `http://localhost:5001`.  
> Ce document décrit le comportement **après** le plan P0/P1/P2 (watermark, disconnect hygiene, GDPR, PII, etc.).

---

## 1. Actors & surfaces

| Acteur | Actions |
|--------|---------|
| **OWNER / TENANT_ADMIN** | Demande connexion, Installer, Sync, Déconnecter (`canManageApps`). |
| **AGENT** | Lecture seule du flow ; voit badge « Modifiée sur Shopify » sur les commandes. |
| **SUPER_ADMIN / PLATFORM_ADMIN + TENANTS_MANAGE** | Demandes, register Client ID/secret, webhooks, alerts Monitoring, retry receipts. |
| **Shopify** | OAuth install/callback ; webhooks orders + `APP_UNINSTALLED` ; compliance URLs Dev Dashboard. |

### :3003

- `/app/apps/shopify` — stepper ; états `NOT_REQUESTED` → `REQUESTED` → `IN_PROGRESS` (« Notre équipe configure votre boutique ») → `READY_TO_INSTALL` → `CONNECTED`.
- Multi-boutiques : liste `connections[]` si plusieurs `AppConnection` pour le tenant.
- Sync / Déconnecter (OWNER/TENANT_ADMIN).

### :3004

- `/requests` — file d’attente + badge count.
- `/requests/:id` — checklist Dev Dashboard **After Lead**, Client ID/secret, URLs compliance GDPR, conflits cross-tenant, WhatsApp.
- `/monitoring` — alerts (DEAD, auth failures, boot resync, reconcile, webhook silencieux) + receipts.

---

## 2. Data model

### AppConnection

Champs clés : `credentialsEnc` (AES-256-GCM / `APP_CREDENTIALS_ENCRYPTION_KEY`), `status`, `lastReconciledAt`, `lastReconcileError`, `lastWebhookAt`, `lastBootResyncError`, `lastRegisteredCallbackUrl`, `authFailureCount`.  
Unique `(provider, externalAccountId)`.

### ConnectionRequest

Statuts : `REQUESTED` \| `IN_PROGRESS` \| `READY_TO_INSTALL` \| `COMPLETED` \| `CANCELLED` \| `REJECTED`.  
Pas d’unicité DB ; blocage applicatif même shop (même tenant + **autre tenant** actif).

**Lien d’install stable** (marchand / WhatsApp / admin) : `{PUBLIC_API_URL}/apps/shopify/start/:requestToken` — token opaque aléatoire, hash SHA-256 en DB (`installTokenHash`), TTL **14 jours**, un seul actif par demande.  
Au clic : validation token + statut `READY_TO_INSTALL` → nouveau nonce/state OAuth (TTL 15 min) → 302 vers l’authorize Shopify.  
Admin : « Régénérer le lien ». Token expiré/invalide → page HTML « Lien expiré, contactez After Lead ».

### Order

Lignes en JSON. `raw` = **résumé minimisé** (id, name, statuses, line_item_count) — pas le payload complet.  
`externalChangedAt` + `externalChangeSummary` si Shopify modifie adresse/phone/lignes alors que status ≠ `PENDING`.

### WebhookReceipt

`payload` nullable ; purge cron : DONE > 7j, FAILED/DEAD > 30j.

### Chiffrement / secrets

| Usage | Env |
|-------|-----|
| Credentials | `APP_CREDENTIALS_ENCRYPTION_KEY` |
| State OAuth | `OAUTH_STATE_SECRET` (**obligatoire**, distinct) |

---

## 3. Lifecycle (résumé)

### a–d Connexion

1. Merchant → `POST /apps/shopify/request` → `REQUESTED` (+ notify admins).
2. Admin → `IN_PROGRESS` puis register credentials → `AppConnection PENDING` + `READY_TO_INSTALL` + **lien stable** (token 14j, jamais l’authorize Shopify brut dans WhatsApp/UI).
3. Install marchand : `GET /apps/shopify/start/:token` → authorize frais → `GET /apps/shopify/callback` (state `OAUTH_STATE_SECRET`, TTL 15m, nonce one-shot) → token → `CONNECTED` + webhooks + request `COMPLETED`.  
   Entrée Dev Dashboard (HMAC) : `GET /apps/shopify/install` reste disponible.
4. Redirect : `{PUBLIC_APP_URL}/app/apps/shopify?connected=1`.

### e–f Webhooks commandes

`POST /webhooks/shopify` : HMAC ; **si status ≠ CONNECTED** (sauf `APP_UNINSTALLED`) → `200 ignored` sans ingestion.  
Receipt → kick / drain 10s → `OrderIngest` (idempotent `(connectionId, externalId)`).  
Updates après confirmation : pas d’overwrite client ; `externalChangedAt` + badge UI.

### g Reconcile (watermark)

- Cron 5 min + Sync manuel → `ReconcileService`.
- `since = lastReconciledAt − 10 min` (overlap), ou backfill `SHOPIFY_RECONCILE_BACKFILL_DAYS` (défaut 7) si null.
- Fetch GraphQL paginé (cursors, page 100) jusqu’à épuisement ; throttle / 429 Retry-After.
- `lastReconciledAt` mis à jour **seulement** après succès complet.

### h Sync manuel

Même logique watermark (`POST /apps/connections/:id/sync`).

### i Disconnect / uninstall

| Action | Effet |
|--------|--------|
| Merchant Disconnect | Delete webhooks Shopify → revoke `api_permissions/current` → wipe `accessToken` → `DISCONNECTED`. Orders conservées. |
| `APP_UNINSTALLED` | Wipe `accessToken`, `DISCONNECTED` (pas d’appel API). |
| Webhooks / reconcile non-CONNECTED | Ignorés (200). |

### j Reinstall

Nouveau OAuth → nouveau token ; `createPending` update unique shop.

### k PUBLIC_API_URL (dev stable)

En local : tunnel Cloudflare **nommé** `afterlead-dev` → `https://api-dev.afterlead.io` → `localhost:5001`.

```bash
# once
cloudflared tunnel login   # domaine afterlead.io
cd backend && npm run dev:tunnel:setup
# every session
npm run dev:tunnel
unset PUBLIC_API_URL && npm run start:dev   # ne pas laisser un vieux PUBLIC_API_URL dans le shell
```

`PUBLIC_API_URL=https://api-dev.afterlead.io`. Les quick tunnels `*.trycloudflare.com` sont **deprecated**.  
Shopify Dev Dashboard : App URL / Redirect / compliance = ce host.  
Boot `ShopifyWebhookBootstrapService` resync ; erreurs → `lastBootResyncError` (alert Monitoring).

```mermaid
sequenceDiagram
  participant M as Merchant
  participant API as Backend
  participant Adm as Admin
  participant S as Shopify
  M->>API: POST /apps/shopify/request
  Adm->>API: register clientId/secret
  M->>S: Install OAuth
  S->>API: callback → CONNECTED + webhooks
  S->>API: orders/create webhook
  API->>API: receipt → Order upsert
  API->>S: reconcile GraphQL (watermark)
```

---

## 4. Security

- HMAC install/callback/webhooks : `clientSecret` / `webhookSecret`.
- State OAuth : `OAUTH_STATE_SECRET`.
- Isolation tenant via JWT + `getOwned` ; unique shop global.
- Demande cross-tenant même shop → `409` message générique ; admin voit `conflicts[]`.
- API marchande orders : **pas** de `raw` ; receipts list : **pas** de `payload`.

### Compliance GDPR (Dev Dashboard URLs)

| Topic | URL |
|-------|-----|
| customers/data_request | `{PUBLIC_API_URL}/webhooks/shopify/compliance/customers-data-request` |
| customers/redact | `.../customers-redact` |
| shop/redact | `.../shop-redact` |

HMAC 401 si invalide ; 200 rapide. Redact anonymise Orders + purge payloads ; data_request → notif admin (export manuel).

---

## 5. Edge cases (actuel)

| Cas | Comportement |
|-----|----------------|
| Typo domaine | 400 validation `.myshopify.com` |
| Mauvais secret | HMAC 401 install / token exchange fail |
| Install avant READY | 404 HTML boutique non enregistrée |
| 2 REQUESTED cross-tenant | Bloqué |
| Token révoqué / uninstall | DISCONNECTED + wipe token ; reconcile/webhooks stop |
| Tunnel down | Reconcile watermark récupère à la reprise (pagination complète) |
| Edit Shopify post-confirm | Badge « Modifiée sur Shopify », pas d’overwrite |
| PCD manquant | Champs vides / fallbacks mapper |
| API version | `SHOPIFY_API_VERSION` ou `2026-10` |

---

## 6. Gaps restants

| Issue | Sévérité | Notes |
|-------|----------|-------|
| Push fulfillment / cancel Shopify | P1 | Spec : `docs/SHOPIFY_FULFILLMENT_PUSH_SPEC.md` — `pushFulfillment: false` |
| Multi-store UX avancée (sélection active) | P2 | Liste exposée ; unique shop global inchangé |
| Export GDPR automatisé | P2 | data_request = notif manuelle |

---

## 7. Admin checklist — onboarding client

> L’app est créée dans le **Dev Dashboard After Lead** (dev.shopify.com, org **« After Lead »**), **pas** chez le client.  
> Une app par client : **« After Lead – {Client} »**.

1. Ouvrir la demande dans Admin → **Demandes**.
2. Créer l’app dans l’org After Lead ; nommer `After Lead – {Client}`.
3. Coller depuis la fiche :
   - **App URL** = `{PUBLIC_API_URL}/apps/shopify/install`
   - **Redirect URL** = `{PUBLIC_API_URL}/apps/shopify/callback`
   - **Compliance webhooks** (3 URLs GDPR ci-dessus)
   - **Scopes** = `read_orders,write_orders,read_products,read_inventory,write_inventory,write_merchant_managed_fulfillment_orders` (ou `SHOPIFY_SCOPES`)
4. **Distribution → Custom** → domaine `xxx.myshopify.com` du client → générer le lien. **Obligatoire** hors org After Lead.
5. Partner Dashboard → app → **API access requests → Protected customer data** (name, email, phone, address) — pour **chaque** nouvelle app.
6. Créer une **version** et la **release** (obligatoire après tout changement d’URL).
7. Admin After Lead : coller **Client ID** + **Client secret** → **Marquer prêt**.
8. Le client (OWNER/TENANT_ADMIN) clique **Installer** — **aucun compte staff client** requis côté After Lead.
9. Vérifier CONNECTED, webhooks, commande test ; Monitoring sans alerts.

### Env requis

- `APP_CREDENTIALS_ENCRYPTION_KEY`
- `OAUTH_STATE_SECRET`
- `PUBLIC_API_URL`
- optionnel : `SHOPIFY_RECONCILE_BACKFILL_DAYS`, `SHOPIFY_API_VERSION`, `SHOPIFY_SCOPES`
