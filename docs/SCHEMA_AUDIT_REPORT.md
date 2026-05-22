# Audit schéma — universalité (mai 2026)

## Phase 1 — CodOrderConfirmation

**Changements**
- Colonne nullable `channelIntegrationId` + index + FK vers `ChannelIntegration`.
- `@@unique([shopDomain, orderId])` conservé (rétrocompatibilité).
- Helper `backend/src/cod/cod-order-confirmation.repository.ts` : résolution `channelIntegrationId` puis repli `shopDomain`.
- Nouvelles confirmations : `shopDomain` + `channelIntegrationId` (quand l’intégration existe).
- `shopify.service.ts`, `pack-pick.service.ts` : lectures/écritures via scope canal + domaine.

**Migration** : `prisma/migrations/20260526120000_cod_confirmation_channel_integration/`

**Build phase 1** : voir sortie des commandes en fin de session.

---

## Phase 2 — ShopifyStore (dépréciation)

**Schéma** : commentaire `@deprecated` sur `ShopifyStore` — préférer `ChannelIntegration` (type `SHOPIFY`).

### Usages `prisma.shopifyStore.*` restants

| Fichier | Usage | Équivalent ChannelIntegration ? | Action |
|---------|--------|----------------------------------|--------|
| `shopify.service.ts` | OAuth, tokens, liste boutiques, accès utilisateur | Partiel (`findFirst` SHOPIFY par `shopDomain`) | **Conservé** : OAuth et `UserShopifyStore` encore sur `ShopifyStore` |
| `auth.service.ts` | `shopifyStoreAccess` au login | Non (droits par boutique legacy) | **Conservé** |
| `users.service.ts` | Assignation admin → boutiques | Non | **Conservé** |
| `inventory.service.ts` | `activeStores` pour import Shopify | Oui (`channelIntegration` SHOPIFY) | **Conservé** : pourrait migrer plus tard |

**Pourquoi pas supprimé** : `UserShopifyStore` lie encore les utilisateurs à `ShopifyStore.id` ; la migration des droits vers `ChannelIntegration` n’est pas faite.

---

## Phase 3 — InventoryLevel

**Vérifié**
- `applyMovement()` → `InventoryLevel` (repli legacy si table absente).
- `checkStockAvailability()` → niveaux + agrégat.
- `listLevels()` / listings → `InventoryLevel` quand table présente.

**Changements**
- `syncLegacyInventoryItemFromLevels` : no-op (plus d’écriture miroir sur `InventoryItem`).
- Script : `backend/scripts/sync-inventory-item-to-levels.ts` (copie → niveau, puis zéro sur article).

**Après sync en prod** : exécuter le script (sans `--dry-run`), puis `reconcileInventoryLevels` ne doit plus signaler `LEGACY_ITEM_STOCK`.

---

## Phase 4 — IdeaDump vs Drive

**Les deux sont actifs dans l’UI** (`/drive-et-notes`, onglets Drive + Notes, corbeille unifiée).

| Module | Modèles | Scope |
|--------|---------|--------|
| Notes | `IdeaDumpFolder`, `IdeaDumpNote`, `IdeaDumpAsset` | `tenantId` + `userId` |
| Drive | `DriveFolder`, `DriveFile` | `tenantId` + `userId` |

**Décision** : garder séparés (UI déjà livrée). Fusion unifiée = chantier ultérieur.

---

## Architecture readiness

### 1. WooCommerce — flux commande

| Étape | Statut | Détail |
|-------|--------|--------|
| Ingest → `UniversalOrder` | OK | `WoocommerceAdapter` + `ChannelService.ingestOrder` |
| COD confirmation | OK (phase 1) | `channelIntegrationId` ; `shopDomain` synthétique `channel:{id}` si absent |
| Inventaire | OK | `InventoryLevel` (script sync legacy si besoin) |
| Pack & Pick | OK | Résolution COD par `channelIntegrationId` |
| Livraison | OK | Même pipeline `PackPickOrder` / statuts internes |

**Manques WooCommerce**
- Webhook / polling ingestion en prod (URL à configurer côté Woo).
- OAuth / credentials Woo dans `ChannelIntegration` (UI paramètres canal).
- Droits utilisateur : encore modèle `ShopifyStore` / `UserShopifyStore` (pas de scope Woo par utilisateur).
- Backfill `channelIntegrationId` sur anciennes lignes `CodOrderConfirmation` (optionnel SQL).

### 2. Nouveau transporteur (DHL, Aramex, …)

| Besoin | Existant | À faire |
|--------|----------|---------|
| Nom transporteur | `FulfillmentConfig.carrierName`, `PackPickOrder.carrierName` | — |
| API transporteur | — | Adapter + credentials par tenant |
| Étiquettes | — | Génération PDF/ZPL, stockage, lien commande |
| Remise colis | `HandToCarrierDto` / statuts pack-pick | Brancher API tracking + mise à jour statut |
| Tarification | Partiel (coûts fulfillment en settings) | Règles par transporteur |

### 3. Partenaire fulfillment center (FC)

`FulfillmentCenterAutoRoutingService` : log conditionnel + log « HTTP not wired ».

**Pour le rendre réel**
1. Contrat API partenaire (URL, auth, idempotence).
2. Mapping `fulfillmentCenterPartner` → client HTTP.
3. Payload commande depuis `UniversalOrder` + lignes + adresse.
4. Callbacks statut (webhook) → `OrderLifecycleService`.
5. Gestion erreurs / retry / file d’attente.
6. Tests E2E avec sandbox partenaire.

---

## Commandes de validation (par phase)

```bash
cd backend
npx prisma validate
npx prisma generate
npm run build
```
