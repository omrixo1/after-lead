# Stock After Lead

After Lead est la **source de vérité** du stock. Les canaux (Shopify aujourd’hui, WooCommerce plus tard) synchronisent le catalogue ; les mouvements passent par le ledger `InventoryMovement`.

## Modèle

- `Product` / `Variant` (SKU unique par tenant, partagé multi-canal)
- `BundleComponent` — réserver un pack réserve les composants
- `Warehouse` — « Entrepôt principal » par défaut
- `InventoryLevel` — `available = onHand - reserved`
- `InventoryMovement` — ledger append-only, idempotent sur `(orderId, type, variantId)`
- `ProductMapping` — `connectionId + externalVariantId` → `variantId`

## Cycle de vie

| Événement | Mouvement | Effet |
|-----------|-----------|--------|
| Confirmation | `RESERVE` | `reserved += qty` |
| Annulation / undo confirmée | `RELEASE` | `reserved -= qty` |
| Expédition (`SHIPPED`) | `SHIP` | `onHand -= qty`, `reserved -= qty` |
| Retour bon état | `RETURN_IN` | `onHand += qty` |
| Retour abîmé | `DAMAGED` | ledger seulement |
| Réception / ajustement | `RECEIVE` / `ADJUST` | `onHand += qty` (+ auto-promote `AWAITING_STOCK`) |

Tous les changements se font en transaction avec `SELECT … FOR UPDATE` sur `InventoryLevel`.

## Paramètres tenant

- `sellWithoutStock` (défaut OFF) — autorise un disponible négatif
- `allowConfirmUnmapped` — confirmer sans mapping catalogue
- `pushStockToShopify` — **Phase 4** (désactivé)

## Phase 4 — Push Shopify (spec)

Par connexion, si `settings.afterLeadManagesShopifyStock === true` (ou `pushStockToShopify` tenant) :

1. Scope `write_inventory` + `read_inventory`
2. Sur chaque mouvement (debounce ~2s), pousser `available` vers la location Shopify liée à `inventoryItemId` du mapping
3. Ne jamais réécrire le stock Shopify si le flag est OFF
4. Journaliser les échecs API sans bloquer le ledger ERP

## Sync catalogue Shopify

- Import GraphQL paginé + webhooks `PRODUCTS_CREATE|UPDATE|DELETE`
- Match SKU tenant → une variante ERP pour plusieurs boutiques
- Option première sync : importer les quantités Shopify comme `RECEIVE` initial
