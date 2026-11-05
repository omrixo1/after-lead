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

Réglages → Inventaire → **Entrepôt (WMS)** :

- `wmsEnabled` — emplacements (uniquement mode stock **After Lead**)
- `wmsPackVerify` — vérification articles au colisage (Phase 3)
- `wmsWavePicking` — vagues (Phase 2)
- `wmsIssueRule` — **FIFO** (défaut, Phase 2) / FEFO (Phase 5, désactivé)
- `wmsFefo` — flag Phase 5

Entrepôts `EXTERNAL_FULFILLMENT` / mode Boutique : miroir only, pas d’emplacements WMS.

## Plan d’entrepôt (designer)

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
| 4–6 | Schéma prêt | Cycle counts, FEFO batches, replenishment / KPIs |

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
