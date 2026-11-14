# Multi-brand (Marque) — plan v1

Status: **awaiting OK before any code / migration commit.**

Answers locked:
1. Evolve `Boutique` → Marque (UI FR/EN/AR). No new Brand layer.
2. v1 = A: Marque fields + `BrandListing` + global switcher + backfill. Carriers & currency stay workspace. Colors later.
3. Also brand-aware: confirmation (chip + queue filter), labels/manifests, manual order + POS. **Not** brand-aware: WMS stations, teams/permissions.

---

## 1. Audit (current)

```mermaid
flowchart LR
  Tenant --> Boutique
  Boutique --> SalesChannel
  SalesChannel --> AppConnection
  AppConnection --> ChannelProduct
  AppConnection --> ProductMapping
  ChannelProduct --> Product
  ProductMapping --> Variant
  Product --> Variant
  Variant --> InventoryLevel
  Order --> Boutique
  Order --> SalesChannel
```

| Concept | Model | Today |
|--------|--------|--------|
| Workspace | `Tenant` | Warehouses, team, carriers, most settings |
| **Marque** | `Boutique` | Already “marque / unité commerciale”: name, logo, labelName, senderPhone, senderAddress, isDefault. Groups channels; label sender overrides |
| Store / canal | `SalesChannel` | Required `boutiqueId`; shopify/woo/manual/pos/custom |
| External shop | `AppConnection` | OAuth; mappings keyed by `connectionId` |
| Catalog | `Product` / `Variant` | **Tenant-only** — one title/price/image for all brands |
| Link “À lier” | `ChannelProduct`, `ProductMapping` | Per connection → physical product/variant |
| Stock | `InventoryLevel` (+ layers/movements) | Shared per variant × warehouse location |
| Order | `Order.boutiqueId` + `salesChannelId` | Set from channel on ingest; lines JSON → `variantId` |
| Sender / MF | `TenantCompany` + boutique overrides | MF always from company `taxId` today; boutique has no MF |
| Carriers | `CarrierAccount` | Tenant (+ optional warehouse) |

**Already boutique-aware:** `/sales-channels/boutiques`, orders/finance `?boutiqueId=`, POS register, `resolveSender(tenant, warehouse, boutiqueId)`.

**Missing vs this plan:** brand listings (per-brand name/price/image), global switcher, confirmation brand chip/filter, boutique MF, UI rename Boutique → Marque, manifests showing brand per parcel.

Key files:
- Schema: [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) (`Boutique` ~634, `Product`/`Variant`/`ChannelProduct`/`ProductMapping`)
- Channels: [`backend/src/sales-channels/`](../backend/src/sales-channels/), [`tenant-seed.ts`](../backend/src/tenant/tenant-seed.ts)
- Catalog sync: [`catalog-sync.service.ts`](../backend/src/inventory/catalog-sync.service.ts)
- Sender: [`tenant-company.service.ts`](../backend/src/tenant/tenant-company.service.ts) `resolveSender`
- UI settings: [`SettingsBoutiquesPage.tsx`](../merchant-app/src/pages/settings/SettingsBoutiquesPage.tsx)
- Confirmation: [`ConfirmationQueuePage.tsx`](../merchant-app/src/pages/orders/ConfirmationQueuePage.tsx)
- Shell: [`shell-topbar.tsx`](../merchant-app/src/components/layout/shell-topbar.tsx)

---

## 2. Target model (v1)

```mermaid
flowchart TB
  Tenant --> Marque["Boutique = Marque"]
  Marque --> SalesChannel
  SalesChannel --> AppConnection
  Tenant --> Product["Product physical"]
  Product --> Variant["Variant physical SKU/barcode/cost/stock"]
  Variant --> InventoryLevel
  Marque --> BrandListing
  BrandListing --> Variant
  AppConnection --> ProductMapping
  ProductMapping --> Variant
  Order --> Marque
  OrderLines["Order.lines JSON"] --> Variant
```

### 2.1 Marque (`Boutique` table kept)

DB table name stays `Boutique` (avoids rewriting every FK). UI + API copy: **Marque / Brand / العلامة**.

| Field | v1 |
|-------|-----|
| `name`, `logo`, `isDefault` | existing |
| `labelName`, `senderPhone`, `senderAddress` | existing (sender on labels) |
| **`senderMf`** | **new** — MF on bordereau; fallback `TenantCompany.taxId` |
| colors | Phase 2 |
| currency / language / carriers | workspace only in v1 |

### 2.2 Physical catalog (unchanged ownership)

- `Product` / `Variant` remain **workspace** entities: SKU, barcode, cost, stock, WMS, pre-pack.
- `Variant.title` / `price` / `imageUrl` and `Product.title` / `imageUrl` stay as **workspace defaults** (WMS, stock labels, “Toutes les marques” fallback).
- Stock, pick, pack, dotations, pre-pack: **unchanged**, no `boutiqueId`.

### 2.3 `BrandListing` (new)

One commercial presentation of a physical variant under one marque.

| Column | Notes |
|--------|--------|
| `id` | cuid |
| `tenantId` | |
| `boutiqueId` | Marque |
| `variantId` | Physical variant |
| `title` | Brand-facing name (product + variant as shown in that shop) |
| `price` | Brand price (TND, 3 decimals) |
| `imageUrl` | Optional brand image |
| `createdAt` / `updatedAt` | |
| `@@unique([boutiqueId, variantId])` | One listing per brand × variant |

Store external IDs stay on **`ChannelProduct` / `ProductMapping`** (already per `connectionId` → brand via `SalesChannel.boutiqueId`). Sync and “À lier” resolve the brand from the connection’s channel, upsert the listing, and keep mapping → physical `variantId`.

Display helper (API + UI):  
`listingTitle(variant, boutiqueId?)` → listing for that brand, else workspace product/variant title. Same for price/image.

### 2.4 Orders

- Brand = `Order.boutiqueId` (from store on ingest; unchanged).
- Lines still point at physical `variantId` → stock / WMS / pre-pack unchanged.
- Manual create: **choose Marque**, then channel (channels filtered to that marque); default = default marque + its default channel.
- POS: register already has `boutiqueId` — UI label → Marque; sale uses that brand’s listings for display/price.

### 2.5 Global switcher

- Shell control: **« Toutes les marques »** | one Marque (logo + name).
- Remembered per user: `UserPreference.selectedBoutiqueId` (`null` = all).
- Applied to: orders, confirmation queue, products, stock (display + “sold by” brands), returns, finance overview, analytics/home (prefer `boutiqueId` over only `connectionId` where both exist).
- React Query / list params: pass `boutiqueId` when a brand is selected; include in query keys.
- WMS routes: **ignore** switcher (shared warehouse work).

### 2.6 Permissions

- No per-brand ACL. Existing `users.manage` / channel settings gates stay. Everyone sees all brands; switcher is a view filter only.

---

## 3. What becomes brand-aware (v1)

| Surface | Behaviour |
|---------|-----------|
| Settings → Canaux | Tab/copy « Marques »; form adds MF; sender preview uses marque + company fallback |
| Shell switcher | Global; persisted on `UserPreference` |
| Orders list | Driven by global switcher (+ keep channel subfilter) |
| Confirmation queue + call card | Logo + name of marque; filter by marque |
| Labels / bordereaux | `resolveSender`: name/phone/address/logo from marque; **MF = `senderMf` ?? company.taxId** |
| Manifests | Print/PDF: brand name (and logo if space) **per parcel/order line** via `order.boutique` |
| Products list / detail | Brand filter → listing fields; “Toutes” → physical + chips of marques that list it |
| Catalog sync / À lier | Upsert `BrandListing` for connection’s marque; link still to physical variant |
| Stock page | Shared qty; show which marques sell the SKU; filter = “has listing in selected marque” |
| Manual order | Pick marque → channel |
| POS | Marque on register (existing field, renamed UI) |
| Finance / analytics | Honor global `boutiqueId` where API already supports it; no new P&L (Phase 3) |
| **WMS** (pick/pack/dotations/pre-pack) | **Not** brand-aware |
| **Teams / permissions** | **Not** brand-aware |

---

## 4. Migration SQL (additive + backfill)

Proposed name: `backend/prisma/migrations/20261115010000_brand_listings_marque/migration.sql`

```sql
-- Multi-marque v1: MF on Boutique + BrandListing + user brand switcher preference.
-- Additive. Backfill is idempotent (NOT EXISTS / ON CONFLICT).

-- 1. Marque: MF on labels (fallback remains TenantCompany.taxId in app code)
ALTER TABLE "Boutique" ADD COLUMN IF NOT EXISTS "senderMf" TEXT;

-- 2. User preference: null = « Toutes les marques »
ALTER TABLE "UserPreference" ADD COLUMN IF NOT EXISTS "selectedBoutiqueId" TEXT;
ALTER TABLE "UserPreference"
  DROP CONSTRAINT IF EXISTS "UserPreference_selectedBoutiqueId_fkey";
ALTER TABLE "UserPreference"
  ADD CONSTRAINT "UserPreference_selectedBoutiqueId_fkey"
  FOREIGN KEY ("selectedBoutiqueId") REFERENCES "Boutique"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Brand listings (commercial presentation per marque × physical variant)
CREATE TABLE IF NOT EXISTS "BrandListing" (
  "id"         TEXT NOT NULL,
  "tenantId"   TEXT NOT NULL,
  "boutiqueId" TEXT NOT NULL,
  "variantId"  TEXT NOT NULL,
  "title"      TEXT NOT NULL,
  "price"      DECIMAL(12,3) NOT NULL DEFAULT 0,
  "imageUrl"   TEXT,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BrandListing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "BrandListing_boutiqueId_variantId_key"
  ON "BrandListing"("boutiqueId", "variantId");
CREATE INDEX IF NOT EXISTS "BrandListing_tenantId_idx"
  ON "BrandListing"("tenantId");
CREATE INDEX IF NOT EXISTS "BrandListing_tenantId_boutiqueId_idx"
  ON "BrandListing"("tenantId", "boutiqueId");
CREATE INDEX IF NOT EXISTS "BrandListing_variantId_idx"
  ON "BrandListing"("variantId");

ALTER TABLE "BrandListing" DROP CONSTRAINT IF EXISTS "BrandListing_tenantId_fkey";
ALTER TABLE "BrandListing"
  ADD CONSTRAINT "BrandListing_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandListing" DROP CONSTRAINT IF EXISTS "BrandListing_boutiqueId_fkey";
ALTER TABLE "BrandListing"
  ADD CONSTRAINT "BrandListing_boutiqueId_fkey"
  FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandListing" DROP CONSTRAINT IF EXISTS "BrandListing_variantId_fkey";
ALTER TABLE "BrandListing"
  ADD CONSTRAINT "BrandListing_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4a. Backfill: one listing on the default marque for every physical variant
--     (title = product + variant; price/image from variant).
INSERT INTO "BrandListing" (
  "id", "tenantId", "boutiqueId", "variantId", "title", "price", "imageUrl", "createdAt", "updatedAt"
)
SELECT
  md5(v."id" || ':' || b."id"),
  v."tenantId",
  b."id",
  v."id",
  CASE
    WHEN v."title" IS NULL OR v."title" = '' OR v."title" = 'Default'
      THEN p."title"
    WHEN p."title" IS NOT NULL AND p."title" <> '' AND p."title" <> v."title"
      THEN p."title" || ' — ' || v."title"
    ELSE COALESCE(NULLIF(v."title", ''), p."title", 'Produit')
  END,
  COALESCE(v."price", 0),
  COALESCE(v."imageUrl", p."imageUrl"),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Variant" v
JOIN "Product" p ON p."id" = v."productId"
JOIN "Boutique" b ON b."tenantId" = v."tenantId" AND b."isDefault" = true
WHERE NOT EXISTS (
  SELECT 1 FROM "BrandListing" bl
  WHERE bl."boutiqueId" = b."id" AND bl."variantId" = v."id"
);

-- 4b. Backfill: for every mapped store variant, ensure a listing exists on that
--     store's marque (so multi-boutique tenants already in prod get listings
--     on non-default marques too). Copy workspace title/price/image if new.
INSERT INTO "BrandListing" (
  "id", "tenantId", "boutiqueId", "variantId", "title", "price", "imageUrl", "createdAt", "updatedAt"
)
SELECT
  md5(pm."variantId" || ':' || sc."boutiqueId"),
  sc."tenantId",
  sc."boutiqueId",
  pm."variantId",
  CASE
    WHEN v."title" IS NULL OR v."title" = '' OR v."title" = 'Default'
      THEN p."title"
    WHEN p."title" IS NOT NULL AND p."title" <> '' AND p."title" <> v."title"
      THEN p."title" || ' — ' || v."title"
    ELSE COALESCE(NULLIF(v."title", ''), p."title", 'Produit')
  END,
  COALESCE(v."price", 0),
  COALESCE(v."imageUrl", p."imageUrl"),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "ProductMapping" pm
JOIN "AppConnection" ac ON ac."id" = pm."connectionId"
JOIN "SalesChannel" sc ON sc."connectionId" = ac."id"
JOIN "Variant" v ON v."id" = pm."variantId"
JOIN "Product" p ON p."id" = v."productId"
WHERE pm."variantId" IS NOT NULL
  AND pm."active" = true
  AND NOT EXISTS (
    SELECT 1 FROM "BrandListing" bl
    WHERE bl."boutiqueId" = sc."boutiqueId" AND bl."variantId" = pm."variantId"
  )
ON CONFLICT ("boutiqueId", "variantId") DO NOTHING;
```

Notes:
- `md5(...)` ids are stable for idempotent re-runs; app continues to use cuid for new rows.
- Prisma schema must add `BrandListing`, `Boutique.senderMf`, `UserPreference.selectedBoutiqueId` (+ relations).
- **No destructive changes.** Existing `boutiqueId` on orders/channels/POS untouched.
- Tenants already have a default boutique + channels attached (`tenant-seed`); no need to recreate brands.

**Before push:** show this SQL again and wait for explicit OK (deploy applies it to Supabase).

---

## 5. Implementation phases (build order)

### Phase 1a — Schema + API foundation
1. Migration above + Prisma models.
2. Extend boutique CRUD DTO with `senderMf`; i18n rename Boutique → Marque (FR/EN/AR) in settings, filters, POS.
3. `BrandListing` service: list by boutique / by variant; upsert; delete with variant/boutique cascade.
4. `resolveSender`: use `boutique.senderMf` before company `taxId`.
5. `UserPreference.selectedBoutiqueId` get/patch endpoint (or fold into existing preferences API).
6. Catalog sync `upsertCatalogVariant`: after physical upsert, upsert `BrandListing` for `SalesChannel.boutiqueId` of the connection (title/price/image from channel payload).
7. Products/stock list APIs: accept `boutiqueId`; when set, join listings and return listing presentation + `brands: [{id,name,logo}]` on each variant.

### Phase 1b — Global switcher + list filters
1. Shell topbar Marque switcher (`Toutes les marques` / one brand); load/save preference; React context.
2. Wire into orders, products, stock, returns, finance, analytics/home query params (and queryKeys).
3. WMS pages: do not read the switcher.

### Phase 1c — Confirmation, labels, manifests, manual, POS
1. Confirmation queue API includes `{ boutique: { id, name, logo } }`; filter `boutiqueId`; UI chip on queue + call panel.
2. Labels already call `resolveSender` — verify MF + logo path; add tests.
3. Manifest print: join `order.boutique`; show marque per parcel line.
4. Manual order dialog: Marque select → filter channels.
5. POS settings copy → Marque; price pick from listing when selling.

### Phase 1d — Verify, commit, push (after your OK on migration)
- Full `npm run verify`.
- Commits: migration → backend API → merchant UI (logical splits).
- Push only after you OK the migration SQL.
- Screenshots on **wms-demo** only.

### Phase 2 (later — not in this build)
- Brand colors (UI accents / optional label chrome).
- Optional per-brand call script and offers.
- Optional per-brand `CarrierAccount` (fallback workspace default).

### Phase 3 (later)
- Finance & Analytique per brand (P&L, COD collected, delivery rate, ad cost if imported).
- Stock **value** stays workspace-level.
- Plan/billing: count marques + stores per plan.

---

## 6. Compatibility / risk

| Risk | Mitigation |
|------|------------|
| Single-brand tenants | Backfill one listing per variant on default marque; UI identical until 2nd marque |
| Already multi-boutique | Backfill 4b creates listings on each mapped marque |
| Local API vs prod DB | Do not push until OK; after deploy, local API works again |
| Price divergence | Orders keep line prices from checkout; listing price is catalog/manual/POS |
| Catalog sync overwriting workspace title | Sync writes **listing** fields; only create physical title when inserting a new variant |
| Preference FK if boutique deleted | `ON DELETE SET NULL` → falls back to « Toutes » |

---

## 7. Out of scope (v1)

- Renaming DB table `Boutique` → `Brand` (UI/API only).
- Per-brand carriers, currency, language, colors.
- Per-brand permissions / WMS brand filter.
- Finance P&L per brand (Phase 3).
- Billing limits on brand count (Phase 3).

---

## 8. Done criteria (v1)

- [ ] Migration applied; every variant has ≥1 listing; mapped multi-marque tenants have listings per marque.
- [ ] UI says Marque/Brand/العلامة; settings edit MF.
- [ ] Global switcher filters the listed surfaces; WMS unaffected.
- [ ] Confirmation shows brand chip + filter.
- [ ] Labels/manifests use marque sender (incl. MF) and show brand on manifest lines.
- [ ] Manual order + POS choose marque.
- [ ] Second marque can list the same physical SKU with different title/price; stock remains one pool.
- [ ] `npm run verify` green; demo screenshots only.
