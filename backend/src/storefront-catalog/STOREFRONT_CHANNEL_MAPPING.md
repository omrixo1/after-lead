# Mappings canal vitrine native

## Convention `sourceVariantId`

Pour les vitrines natives (canal `MANUAL` lié à un `Website`), chaque fiche publiée
(`StorefrontProduct` en statut `PUBLISHED`) possède un `ChannelProductMapping` :

| Champ | Valeur |
|-------|--------|
| `channelIntegrationId` | `Website.channelIntegrationId` (canal MANUAL du site) |
| `channelType` | `MANUAL` |
| `sourceVariantId` | **`StorefrontProduct.id`** (identifiant de la fiche vitrine, pas l’`InventoryItem`) |
| `inventoryItemId` | Article du pool universel vendu |

Clé unique : `(channelIntegrationId, sourceVariantId)` — deux sites du même tenant peuvent
lister le même `InventoryItem` avec des fiches et mappings distincts.

## Cycle de vie

- **Publication** → `upsert` mapping actif (`isActive: true`)
- **Dépublier** (`DRAFT`) → `isActive: false`
- **Suppression fiche** → `isActive: false`

Les commandes COD vitrine référencent `sourceVariantId = StorefrontProduct.id` ; le cycle
`OrderLifecycleService` / `applyMovement` décrémente le pool via `inventoryItemId` du mapping.

## Écart sync stock externe

Les ventes natives mettent à jour le pool ERP ; Shopify/Woo/Presta ne reçoivent pas encore
de push automatique. Voir `ChannelStockPushService` (stub) pour l’extension future.
