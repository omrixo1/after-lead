# WMS After Lead

Warehouse Management System sur l’inventaire multi-entrepôt existant
(buckets, ledger `InventoryMovement`, réceptions, BC, QC, lots d’expédition).

## Flux opérationnel

```
Réception → Rangement → Préparation (picking) → Colisage (vérification) → Lot → Expédition
```

| Étape | Terme FR | Terme technique |
|-------|----------|-----------------|
| 1 | Réception | `RECEIVE` / réception BC → zone **Réception** |
| 2 | Rangement | Putaway (`PUTAWAY`) |
| 3 | Préparation | Picking (`PICK`) / vagues |
| 4 | Colisage | Pack verification |
| 5 | Lot | `ShipmentLot` |
| 6 | Expédition | Manifest / SHIP |

## Activation

Réglages → Inventaire & WMS → **Entrepôt (WMS)** (`/app/settings/inventaire/entrepot`) :

- `wmsEnabled` — emplacements (uniquement mode stock **After Lead**)
- `wmsPackVerify` — vérification articles au colisage (Phase 3)
- `wmsWavePicking` — vagues (Phase 2)
- `wmsIssueRule` — **FIFO** (défaut, Phase 2) / FEFO (Phase 5, désactivé)
- `wmsFefo` — flag Phase 5

Entrepôts `EXTERNAL_FULFILLMENT` / mode Boutique : miroir only, pas d’emplacements WMS.

## Structure d’entrepôt (formulaires — défaut)

Page **Structure** (`/app/wms/structure`) : aucun dessin, uniquement des formulaires.

```
Entrepôt → Zone (nom libre, optionnelle) → Allée (A, B…) → Rack → Niveau → Casier
```

- **Types de rack** (`WarehouseRackType`) : Étagère (`SHELVING`), Rack palette (`PALLET_RACK`),
  Zone au sol (`FLOOR_AREA`), Mur de casiers (`BIN_WALL`).
- **Codes automatiques** via la règle de nommage (défaut `{aisle}-{rack}-{level}-{bin}` → `A-01-2-03`).
  Jetons : `{aisle} {rack} {level} {bin} {zone}`. Modifiable dans Réglages → Inventaire & WMS → Codes d’emplacement
  ou depuis la page Structure (exemple en direct). Ne renomme pas les codes existants.
- **Ajouter des racks** : zone, type, allée, nb racks / niveaux / casiers, capacité →
  aperçu live (« 48 emplacements : A-01-1-01 … A-04-3-04 », conflits) → Créer.
  Les racks suivants d’une allée existante continuent la numérotation (A-05…).
- **Arbre** Zone › Allée › Rack › Niveau › Casiers, avec compteurs et barres de remplissage.
  Actions : ajouter un niveau / des casiers, renommer (zone, allée, emplacement),
  désactiver, imprimer les étiquettes (allée, rack, niveau, sélection — formats 50×30, 50×25, 100×50, A4).
- **Désactivation bloquée** si un casier contient du stock, du réservé ou une tâche ouverte :
  la modale liste les casiers avec un raccourci « Déplacer le stock » (`/app/wms/move?from=&sku=&qty=`).
  Rien n’est supprimé : `WarehouseLocation.active = false`.
- **Guide en 3 étapes** quand l’entrepôt n’a pas encore de structure.
- Les emplacements créés avant la Structure (sans position) restent valides et utilisables ;
  ils sont comptés à part (« autres emplacements ») et listés dans **Emplacements**.

Page **Emplacements** (`/app/wms/locations`) : tableau code / zone / type / capacité / quantité /
produits / statut ; filtres zone, allée, vide / partiel / plein ; recherche produit, SKU ou code-barres
(bandeau « où est ce produit ») ; tiroir avec contenu, couches FIFO, derniers mouvements et actions
(déplacer, compter, étiquette, renommer, désactiver).

**Logique**

- **Rangement** (`choosePutawayLocation`, `@afterlead/shared`) : 1) le casier qui contient déjà
  le produit (capacité respectée), 2) le casier vide le plus proche dans la même zone
  (distance physique allée › rack › niveau › casier), 3) le premier casier vide dans l’ordre du
  chemin, 4) sinon l’ancienne suggestion (emplacement par défaut).
- **Préparation** : chemin en serpentin (allées dans l’ordre ; racks croissants dans les allées
  impaires A, C…, décroissants dans les paires B, D… ; puis niveau, casier ; emplacements sans
  position ensuite), affiché en liste numérotée dans `/app/wms/pick` ; égalité → FIFO (`receivedAt`).
- **Comptage par casier** : pas encore d’API (l’ajustement reste par entrepôt) ; le bouton
  « Compter » ouvre l’écran Comptages & ajustements. Prochaine phase WMS (4a, voir Phases).

Modèle (additif, migration `20261109210000_wms_structure`) : `WarehouseArea` (zones libres),
`WarehouseLocationSlot` (1:1 avec `WarehouseLocation` : allée, rack, niveau, casier, type),
`WmsStructureSettings` (règle de nommage par tenant).

APIs web (`inventory/…`, lecture `wms.view` / `inventory.view` ; écriture managers + `wms.layout` ou `inventory.adjust`) :

- `GET|PUT wms/structure/settings`
- `GET wms/warehouses/:id/structure`
- `POST …/structure/zones` · `PATCH …/structure/zones/:areaId`
- `POST …/structure/racks/preview` · `POST …/structure/racks`
- `POST …/structure/levels` · `POST …/structure/bins` · `POST …/structure/aisles/rename`
- `POST …/structure/deactivate/check` · `POST …/structure/deactivate`
- `GET …/locations?areaId&aisle&fill&q` · `GET|PATCH …/locations/:locationId`
- `GET …/putaway-suggestion?variantId&qty`

## Plan d’entrepôt graphique (désactivé)

Le designer 2D, la carte live et la vue 3D sont masqués derrière le flag **`WMS_VISUAL_DESIGNER`**
(défaut `false`) : backend `WMS_VISUAL_DESIGNER=true` (écritures du designer, sinon 404) et build web
`VITE_WMS_VISUAL_DESIGNER=true` (routes + menu ; sinon `/app/wms/map`, `/app/wms/layout` et
`/app/wms/warehouses/:id/layout` redirigent vers la Structure et les chunks konva / three.js ne sont
pas générés). Tables et données du plan conservées. Les lectures `/v1 …/layout/*` restent servies.

Le designer 2D (`/app/wms/layout?mode=design`) dessine **uniquement le stockage** :
structure (mur / porte / colonne / no-go), zones **Storage area** (nom + couleur libres),
unités de stockage (rack / pallet / bulk / bin wall), et un marqueur **Entrance / dock**
(origine putaway / chemins de pick). Les types opérationnels du enum `WarehouseZoneType`
(Receiving, QC, Packing, …) restent en base pour les emplacements existants mais sont
masqués dans l’UI (convertis en Storage area au chargement). Publier exige ≥1 Entrance/dock.
Ne jamais publier de layouts de test sur un tenant réel — utiliser un tenant démo.

## Modèle

```
Warehouse → WarehouseZone (enum conservé) → WarehouseLocation (code, pickable, sortOrder)
InventoryLevel (variantId + locationId) — buckets inchangés
StockLayer — couches FIFO (receivedAt, qtyRemaining, unitCost?, batch?/expiry? Phase 5)
```

Migration Phase 1 (prod-safe) : voir **[WMS-MIGRATION.md](./WMS-MIGRATION.md)** —
`20261031170000_wms_additive` → `20261031170100_wms_backfill` → enforce NOT NULL
en `migrations_pending/` (après dry-run dump).

Dry-run : `cd backend && npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/wms-phase1-dry-run.ts`

## Phases

| Phase | Statut | Contenu |
|-------|--------|---------|
| 1 | Livré | Zones, emplacements, barcodes, labels, move, settings, schéma P2–6 |
| 2 | Livré | FIFO layers, putaway, pick/waves, PWA `/app/wms/pick`, cron invariant |
| 3 | Livré | Colisage `/app/wms/pack` + gate `markPacked` si `wmsPackVerify` |
| Structure | Livré | Structure par formulaires, Emplacements, chemin serpentin, suggestion de rangement ; designer graphique derrière `WMS_VISUAL_DESIGNER` |
| **4a** | **Prochaine** | **Comptage par casier** : API + écran (web et `/v1` Android) « scanner le casier → scanner / saisir les articles → écart », ajustement de l’`InventoryLevel` du casier et des `StockLayer` FIFO (invariant respecté), mouvement `ADJUST` tracé avec le casier, droits managers / préparateurs ; le bouton « Compter » du tiroir Emplacement ouvre ce comptage au lieu de Comptages & ajustements par entrepôt |
| 4–6 | Schéma prêt | Cycle counts planifiés, FEFO batches, replenishment / KPIs |

## Invariant FIFO

`sum(StockLayer.qtyRemaining)` par `(variantId, locationId)` == `InventoryLevel.onHand`.

Job nightly `WmsLayerInvariantCron` (3h) + alerte managers (`WMS_LAYER_DRIFT`). Désactiver : `WMS_LAYER_INVARIANT_CRON=0`.

## Rôle Préparateur

`MembershipRole.PREPARATEUR` — accès API/UI inventaire WMS (putaway, pick) + écran PWA Préparation.

## APIs Phase 2

- `POST /inventory/wms/putaway` · `…/confirm`
- `POST /inventory/wms/pick/tasks` · `POST …/waves` · `…/confirm` · `…/short`
- Hint pick : `Prendre en priorité le stock reçu le JJ/MM`
- `POST /inventory/wms/pack/:orderId/start|scan|complete|reset`
