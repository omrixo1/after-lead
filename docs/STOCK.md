# Stock After Lead

After Lead est la **source de vérité** du stock. Les canaux (Shopify aujourd’hui, WooCommerce plus tard) synchronisent le catalogue ; les mouvements passent par le ledger `InventoryMovement`.

## Modèle

- `Product` / `Variant` (SKU unique par tenant, partagé multi-canal)
- `BundleComponent` — réserver un pack réserve les composants
- `Warehouse` — « Entrepôt principal » par défaut
- `InventoryLevel` — `available = onHand - reserved`
- `InventoryMovement` — ledger append-only, idempotent sur `(orderId, type, variantId)`
- `ProductMapping` — `connectionId + externalVariantId` → `variantId`

## Vente sans stock (par produit)

Flag `Product.sellWithoutStock` (« Vente sans stock »). **Précommande** : le produit peut être commandé à 0 stock. **Ce n’est pas** « préparer / confirmer sans stock ».

| Étape | OFF | ON |
|-------|-----|----|
| Ingest (0 dispo) | `AWAITING_STOCK` (Non appelée) | `PENDING` (file d’appels) |
| Confirmation, stock OK | `RESERVE` → `CONFIRMED` | idem |
| Confirmation, stock KO | `AWAITING_STOCK` + `confirmedAt` | idem (pas de réserve) |
| Confirmées | toujours = stock réservé, prêt à préparer | |

À la réception / ajustement / retour / miroir canal (delta &gt; 0) : `promoteAwaitingStockFifo` —

1. Confirmées en attente (`confirmedAt` set), FIFO `confirmedAt` → `RESERVE` → `CONFIRMED`
2. Puis non appelées, FIFO `createdAt` → `PENDING`

Onglet **Attente stock** : chips « Confirmées en attente » / « Non appelées », manques par commande (`Produit X : 0 dispo, 2 demandés`), agrégat achats `purchaseNeeds`.

Inventaire : colonne **Commandes en attente** = qty demandée par les commandes **confirmées** en attente (surlignée).

## Cycle de vie

| Événement | Mouvement | Effet |
|-----------|-----------|--------|
| Confirmation | `RESERVE` | `reserved += qty` (échec → Attente stock + `confirmedAt`) |
| Annulation / undo confirmée | `RELEASE` | `reserved -= qty` |
| Expédition (`SHIPPED`) | `SHIP` | `onHand -= qty`, `reserved -= qty` |
| Retour bon état | `RETURN_IN` | `onHand += qty` (+ promo) |
| Réception / ajustement | `RECEIVE` / `ADJUST` | `onHand += qty` (+ promo si delta &gt; 0) |
| Miroir canal | `ADJUST` | idem (+ promo si delta &gt; 0, hors tx ouverte) |

Tous les changements se font en transaction avec `SELECT … FOR UPDATE` sur `InventoryLevel`.

## Paramètres tenant

- `allowConfirmUnmapped` — confirmer sans mapping catalogue
- `pushStockToChannel` — **Phase 4** (désactivé)

## Phase 4 — Push Shopify (spec)

Par connexion, si `settings.afterLeadManagesShopifyStock === true` (ou `pushStockToChannel` tenant) :

1. Scope `write_inventory` + `read_inventory`
2. Sur chaque mouvement (debounce ~2s), pousser `available` vers la location Shopify liée à `inventoryItemId` du mapping
3. Ne jamais réécrire le stock Shopify si le flag est OFF
4. Journaliser les échecs API sans bloquer le ledger ERP

### Vente sans stock ↔ politique inventaire Shopify (spec)

Quand le push stock est actif, pour chaque variante mappée :

- `Product.sellWithoutStock === true` ↔ Shopify inventory policy **`CONTINUE`** (« Continuer à vendre en rupture »)
- `false` ↔ policy **`DENY`**

Synchronisation bidirectionnelle envisagée : lecture policy Shopify à l’import catalogue ; écriture policy lors du toggle ERP. **Pas implémenté** — spec seulement.

## Sync catalogue Shopify

- Import GraphQL paginé + webhooks `PRODUCTS_CREATE|UPDATE|DELETE`
- Match SKU tenant → une variante ERP pour plusieurs boutiques
- Option première sync : importer les quantités Shopify comme `RECEIVE` initial
