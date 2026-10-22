# Stock After Lead

Deux sources de vérité possibles, choisies par le marchand dans
**Réglages → Inventaire → « Source du stock »** :

- **After Lead (recommandé, défaut)** : After Lead est maître — réceptions,
  ajustements, réservations. Les quantités des boutiques sont ignorées en
  entrée ; elles peuvent **recevoir** le stock (voir « Envoi » plus bas).
- **Boutique** : une boutique connectée (Shopify ou WooCommerce) est maître,
  choisie via le sélecteur obligatoire **« Boutique maître »**. After Lead
  recopie son stock (webhooks inventaire + sync catalogue) par emplacement
  mappé ; les réceptions / ajustements manuels sont **désactivés** avec une
  explication (page Inventaire en lecture seule, API en 403).
  Le **disponible** vaut alors : stock boutique recopié − nos réservations
  pour les commandes confirmées non expédiées (même règle que le miroir
  Shipper) — pas de survente tant que la boutique affiche encore l’ancienne
  quantité. `onHand` n’est jamais muté localement ; l’expédition solde la
  réservation, l’annulation la libère. On ne pousse jamais vers la boutique
  maître.

Le bloc « Actuellement : … depuis le … par … » rappelle le mode en cours.
L’envoi par boutique se règle via le lien « Régler l’envoi par boutique →
Produits → Synchronisation du stock ».

**Bascule de source** : dialogue de confirmation obligatoire.

- Boutique → After Lead : les quantités recopiées deviennent le stock de
  départ (« Partir du stock actuel ») ou remise à zéro explicite.
- After Lead → Boutique : le stock local sera écrasé par celui de la
  boutique (import par emplacement après sync catalogue).
- Chaque bascule écrit un **snapshot** des niveaux + une entrée d’audit
  (`inventory.source_switch`) et signale les variantes dont le réservé
  dépasse le stock.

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

À la réception / ajustement / retour / miroir canal (delta > 0) : `promoteAwaitingStockFifo` —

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
| Réception / ajustement | `RECEIVE` / `ADJUST` | `onHand += qty` (+ promo si delta > 0) |
| Miroir canal | `ADJUST` | idem (+ promo si delta > 0, hors tx ouverte) |

Tous les changements se font en transaction avec `SELECT … FOR UPDATE` sur `InventoryLevel`.

## Page « Synchronisation du stock » (Produits)

Une ligne par boutique connectée : canal, **direction** (logos), état
(OK / erreurs), activé le, dernière synchro, **Synchroniser maintenant**.

- **Source = After Lead** : chaque boutique a un interrupteur
  « Envoyer le stock vers la boutique » + le mapping d’emplacements
  (emplacement boutique ↔ emplacement After Lead), **requis avant
  l’activation**.
- **Source = Boutique** : la ligne de la boutique maître affiche
  « Boutique maître (reçoit → After Lead) » et n’est pas modifiable ici ;
  les autres boutiques peuvent activer « Envoyer » pour recevoir le stock
  recopié. **On ne pousse jamais vers la boutique maître.**

## Envoi du stock vers les boutiques (`StockPushService`)

Config par connexion dans `AppConnection.settings.stockPush`
(`enabled`, `locationMappings`, `lastPushed`, `variantErrors`, `lastPushAt`).

1. **Shopify** : mutation GraphQL `inventorySetQuantities`
   (`name: "available"`, quantité DISPONIBLE = onHand − reserved de
   l’emplacement mappé). Scope **`write_inventory`** requis (ajouté aux
   scopes par défaut) : sans lui, la page affiche
   « Reconnecter pour autoriser » et l’activation est refusée.
   Le client GraphQL réessaie déjà sur 429 / throttle.
2. **WooCommerce** : même modèle via REST — `PUT /wp-json/wc/v3/products/{id}`
   (ou `/products/{parent}/variations/{id}`) avec
   `{ manage_stock: true, stock_quantity }`, un retry sur 429.
3. **Déclenchement** : chaque mouvement du ledger programme un push
   **débouncé ~5 s par variante** ; **reconcile complète chaque nuit**
   (03:30, forcée) + bouton « Synchroniser maintenant ».
4. **Idempotence** : la dernière quantité poussée par
   `inventoryItemId@locationId` est mémorisée ; une quantité inchangée
   n’est pas réécrite (sauf reconcile forcée).
5. **Protection d’écho** : un webhook inventaire qui annonce exactement
   la quantité que l’on vient de pousser (< 15 min) est ignoré
   (`echo_own_push`) — nos propres écritures ne rebouclent pas.
6. **Erreurs par variante** : journalisées dans la config et affichées
   dans la colonne État ; elles ne bloquent jamais le ledger.

### Vente sans stock ↔ politique inventaire Shopify (spec)

Quand le push stock est actif, pour chaque variante mappée :

- `Product.sellWithoutStock === true` ↔ Shopify inventory policy **`CONTINUE`** (« Continuer à vendre en rupture »)
- `false` ↔ policy **`DENY`**

Synchronisation bidirectionnelle envisagée : lecture policy Shopify à l’import catalogue ; écriture policy lors du toggle ERP. **Pas implémenté** — spec seulement.

## Sync catalogue Shopify

- Import GraphQL paginé + webhooks `PRODUCTS_CREATE|UPDATE|DELETE`
- Match SKU tenant → une variante ERP pour plusieurs boutiques
- Option première sync : importer les quantités Shopify comme `RECEIVE` initial
