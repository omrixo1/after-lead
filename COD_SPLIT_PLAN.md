# COD_SPLIT_PLAN — `CodConfirmationsPage.tsx`

**Source:** `merchant-app/src/pages/CodConfirmationsPage.tsx` (5 635 lignes, fichier unique)  
**Objectif:** découpage sûr en `merchant-app/src/pages/cod-confirmations/` sans changer le comportement agent.  
**Date:** 2026-05-18

---

## 1. STRUCTURE MAP (plages de lignes)

### 1.1 Module scope (hors composant) — L1–L1232

| Bloc | Lignes | Description |
|------|--------|-------------|
| Imports | 1–186 | React, RQ, auth, fulfillment, UI, APIs Shopify/COD, dialogs déjà extraits |
| Export helpers | 189–238 | `toCsvCell`, `downloadTextFile`, `exportRowsCsv/Xlsx/Pdf` |
| Date / history parsers | 240–343 | `toDatetimeLocalValue`, `parseCodCallHistory`, `mergeCodActivityNewestFirst` |
| Settings slug / ID helpers | 344–413 | `isCodBuiltInMarkMenuId`, `newCodMarkMenuStoredValue`, disqual labels |
| Delivery / status labels | 414–637 | `statusLabel`, `deliveryStatusLabel`, `optionToneClass`, badges |
| Order display helpers | 638–697 | `orderedProductLabel`, `formatOrderTotal`, `orderLineItemsTotalQty` |
| Table row pinning | 686–715 | `codTableRowPinnedForDueCallback` |
| Types + optimistic merge | 717–882 | `CodTableRow`, `mergeOptimisticCodConfirmation` |
| Filter / toolbar labels | 884–921 | `COD_STATUS_FILTER_VALUES`, `codStatusFilterTriggerLabel`, financial/payment labels |
| Phone / column utils | 923–1000 | `formatPhoneForTable`, `codColumnTextAlign`, `codToolbarFilterPillClass` |
| Pagination UI helper | 1022–1052 | `visiblePageItems`, `codShopDisplayLabel` |
| Settings serialize/compare | 1054–1140 | `serializeMarkMenuForCompare`, `deriveCodMarkMenuItemsForUi`, `mergeCodAppSettingsForUi` |
| API error parsers | 1142–1232 | `parseInsufficientStockPayload`, `parseCustomerBlacklistedPayload`, `userCanForceBlacklistConfirm` |

**Cible extraction immédiate (Phase 0):** déplacer tout L189–L1232 vers `cod-confirmations/lib/` (fichiers thématiques) — **zéro état React**.

### 1.2 `CodConfirmationsPage` — logique — L1234–L3036

| Bloc | Lignes | Description |
|------|--------|-------------|
| Hooks layout colonnes | 1247–1259 | `useCodTableColumnLayout()` (hook externe `@/lib/cod-table-column-layout`) |
| State + refs déclarations | 1260–1358 | ~40 `useState`, ~14 `useRef` |
| Queries + settings load | 1317–1434 | `channelIntegrationsQ`, `loadCodSettings`, fulfillment settings effect |
| Derived settings (mark/disqual menus) | 1436–1504 | `enabledMarkOptions`, dirty flags `purchaseReasonsDirty`, etc. |
| Settings modal hydrate effects | 1506–1556 | Hydratation `*Local` à l’ouverture ; disqualify default slug |
| Stores + search debounce | 1558–1595 | `loadStores`, debounce 300 ms |
| Orders query key + cache patchers | 1597–1707 | `codOrdersQueryKey`, `patchCodOrdersQueryCache`, `revertCodOptimisticOnError` |
| **`ordersQuery`** | 1709–1738 | `useQuery` — page commandes + confirmations |
| Sync confirmations + pagination derived | 1740–1826 | `codTableRows`, doublon grouping, pin rappels dus |
| Export rows + selection prune | 1828–1911 | `exportRows`, `exportRowsForAction`, `selectedRowIds` cleanup |
| Filter/page reset effects | 1913–1975 | Reset page/cursor on filter change ; shop change clears filters |
| **Persistence core** | 1977–2143 | `persistCodConfirmation`, `updateStatus`, `applyCallCapDisqualify`, `submitDisqualify` |
| Blacklist + settings saves | 2145–2347 | `toggleCustomerBlacklist`, `saveCodMaxCallAttempts`, mark/disqual/manual/purchase saves |
| **Page header** (`useLayoutEffect`) | 2349–2429 | Shop selector, manual order CTA, settings gear (super-admin) |
| Schedule modal handlers | 2431–2489 | `openScheduleCallbackModal`, `submitScheduleCallback` |
| Error banners + delivery options | 2491–2540 | `tableErrorBanner`, `codDeliveryUiOptions`, confirm modal derivations |
| **Confirm flow** (stock preview, modal) | 2542–2968 | `prefetchStockForConfirm`, `openConfirmOrderModal`, `submitConfirmModal` |
| **Delivery sync effect** | 2970–3036 | Auto-persist `deliveryType` forcé par tenant (boucle sur `pagedOrders`) |

### 1.3 Early returns (pas de table) — L3038–L3102

| Bloc | Lignes | Condition |
|------|--------|-----------|
| Loading shell | 3038–3040 | `!fulfillmentNavReady \|\| fulfillmentSettingsLoading` |
| Stores loading | 3042–3044 | `loadingStores` |
| Page désactivée | 3046–3102 | `!showConfirmationPage` — callout FC ou lien fulfillment |

### 1.4 JSX principal — L3104–L5635

| Bloc | Lignes | Description |
|------|--------|-------------|
| **Root + settings modal wrapper** | 3104–3107 | `DialogPrimitive.Root` englobe toute la page (modal paramètres) |
| **Card shell** | 3108–4596 | Contenu principal dans `<Card>` |
| ↳ CardHeader — **toolbar in-card** | 3109–3398 | Filtres recherche/période/statut/paiement/financier, colonnes, refresh, export |
| ↳ CardContent | 3399–4594 | Erreurs, skeleton, table, pagination |
| ↳↳ Error banners | 3400–3418 | `tableErrorBanner`, `stockMappingWarning` |
| ↳↳ Initial skeleton | 3419–3427 | `SkeletonTable` si `isPending` sans data |
| ↳↳ Empty state | 3428–3457 | Aucune commande / reset filtres |
| ↳↳ **Table block** | 3458–4442 | Skeleton refetch + `<Table>` |
| ↳↳↳ TableHeader (drag/resize colonnes) | 3472–3616 | DnD colonnes, tooltips, `beginResize` |
| ↳↳↳ **TableBody — rows inline** | 3617–4439 | `codTableRows.map` — **~820 lignes** ; `cellContent(colId)` switch géant |
| ↳↳ **Pagination footer** | 4443–4591 | « Affichage X–Y sur Z », page size, nav curseur |
| **Settings dialog portal** | 4598–5331 | Super-admin : tentatives max, menu Marquer, motifs annulation, motifs achat, sources manuelles |
| **`CodConfirmOrderDialog`** | 5333–5387 | Déjà dans `@/components/cod-confirm-order-dialog` |
| **Schedule callback dialog** | 5389–5497 | `DialogPrimitive` inline — rappel planifié |
| **Disqualify dialog** | 5499–5616 | Motif d’annulation (hors menu Marquer) |
| **`CodOrderDetailsDialog`** | 5618–5632 | Déjà dans `@/components/cod-order-details-dialog` |

### 1.5 Colonnes agent (dans `cellContent`, L3664–~4380)

| Colonne `CodColumnId` | Rôle agent |
|----------------------|------------|
| `call` | Boutons Appel / Rappel / menu statut intermédiaire |
| `confirm` | Bouton Confirmer, états lecture seule, hover stock warm |
| `status` | Dropdown « Marquer… » (`markStatusMenuOrderId`, `updateStatus`) |
| `phone` | Lien `tel:` + blacklist hint |
| `delivery` | Badge pipeline livraison |
| `details` | Popover activité + lien détails commande |

---

## 2. STATE INVENTORY

**Total déclarations dans le composant:** 40× `useState`, 14× `useRef`, plus `useCodTableColumnLayout()` (état layout persisté localStorage).

### 2.1 `useState` — classification

| State | Lignes | Contrôle | Classe | Lit/écrit par |
|-------|--------|----------|--------|---------------|
| `draggingColumnId` | 1260 | DnD header colonne | **(a)** local table header | TableHeader L3511–3576 |
| `dragOverColumnId` | 1261 | Drop target colonne | **(a)** | TableHeader |
| `stores` | 1263 | Liste boutiques COD | **(b)** shared | Header shop, toolbar, guards |
| `selectedShopDomain` | 1264 | Boutique active | **(b)** shared — candidat URL/searchParams | Query key, tous handlers, header |
| `confirmationsByOrderId` | 1265 | Map conf par `orderId` | **(b)** **cœur domaine** | Table, tous modals, optimistic updates |
| `loadingStores` | 1270 | Chargement boutiques | **(b)** | Early return, header disabled |
| `savingOrderId` | 1271 | Ligne/modal en cours de save | **(b)** | Table cells, 3 dialogs |
| `markStatusMenuOrderId` | 1273 | Menu « Marquer » ouvert | **(a)** | Colonne status |
| `error` | 1274 | Erreur mutation globale | **(b)** | Banner, handlers catch |
| `stockMappingWarning` | 1275 | Warning SKU non mappés post-confirm | **(b)** | Banner L3411 ; set dans `submitConfirmModal` |
| `pageSize` | 1276 | Taille page | **(b)** | Query key, pagination footer |
| `page` | 1277 | Index page (0-based) | **(b)** | Query key, pagination |
| `cursorStack` | 1278 | Stack curseurs pagination | **(b)** | Pagination nav |
| `pageCursor` | 1279 | Curseur page courante | **(b)** | Query key |
| `searchQuery` | 1280 | Recherche immédiate | **(b)** | Toolbar input |
| `debouncedSearch` | 1281 | Recherche query (300 ms) | **(c)** dérivé — pourrait être seul debounced | Query key ; **garder** pour éviter refetch à chaque frappe |
| `periodFrom` / `periodTo` | 1283–1284 | Filtre période | **(b)** — candidat URL | Query key, toolbar |
| `codStatusFilter` | 1285 | Filtre statut COD | **(b)** | Query key, cache patch filter |
| `financialFilter` | 1286 | Filtre paiement Shopify | **(b)** | Query key |
| `codPaymentFilter` | 1287 | Filtre COD/prépayé | **(b)** | Query key |
| `selectedRowIds` | 1288 | Sélection export | **(b)** | Checkbox table + export |
| `codSettings` | 1290 | Settings serveur (super-admin) | **(b)** | Settings modal, mark menus, confirm dialog |
| `codDraft` | 1291 | Brouillon tentatives max | **(a)** settings | Settings modal section Appels |
| `purchaseReasonsLocal` | 1292 | Brouillon motifs achat | **(a)** settings | Settings modal |
| `manualSourcesLocal` | 1293 | Brouillon sources manuelles | **(a)** settings | Settings modal |
| `markMenuLocal` | 1294 | Brouillon menu Marquer | **(a)** settings | Settings modal |
| `disqualMenuLocal` | 1295 | Brouillon motifs annulation | **(a)** settings | Settings modal |
| `codSettingsLoading` | 1311 | Loading settings | **(a)** settings | Settings modal skeleton |
| `codSettingsError` | 1312 | Erreur load settings | **(a)** settings | Settings modal |
| `fulfillmentSettings` | 1313 | Settings fulfillment boutique | **(b)** shared | Labels livraison, colonne delivery, confirm |
| `fulfillmentSettingsLoading` | 1314 | Loading fulfillment | **(b)** | Early return L3038 |
| `fulfillmentSettingsRefresh` | 1315 | Bump reload fulfillment | **(b)** | Effect dépendance |
| `codSettingsSaving` | 1332 | Save settings in flight | **(a)** settings | Settings modal boutons |
| `codSettingsFeedback` | 1333 | Toast inline settings | **(a)** settings | Settings modal |
| `codSettingsModalOpen` | 1334 | Modal paramètres ouvert | **(a)** settings | Dialog + hydrate effect |
| `confirmModalOrder` | 1335 | Commande en cours de confirmation | **(a)** confirm dialog | `CodConfirmOrderDialog` |
| `confirmOpenSeq` | 1337 | Force remount dialog confirm | **(a)** confirm | `CodConfirmOrderDialog` key |
| `confirmError` | 1338 | Erreur modal confirm | **(a)** confirm | `CodConfirmOrderDialog` |
| `confirmInsufficientStock` | 1339–1341 | Échec stock preview | **(a)** confirm | Confirm dialog + handlers |
| `confirmStockPreviewLoading` | 1342 | Loading preview stock | **(a)** confirm | Confirm dialog |
| `confirmWarehouseOptions` | 1343–1345 | Entrepôts préparation | **(a)** confirm | Confirm dialog |
| `confirmWarehouseLoading` | 1346 | Loading entrepôts | **(a)** confirm | Confirm dialog |
| `codBlacklistWarn` | 1347–1350 | Avertissement client blacklisté | **(a)** confirm | Confirm dialog |
| `scheduleModalOrder` | 1351 | Commande rappel | **(a)** schedule dialog | L5389–5497 |
| `scheduleDraftAt` | 1352 | Date/heure rappel | **(a)** schedule | Schedule form |
| `scheduleError` | 1353 | Erreur schedule | **(a)** schedule | Schedule dialog |
| `disqualifyModalOrder` | 1354 | Commande disqualify | **(a)** disqualify dialog | L5499–5616 |
| `disqualifyReasonSlug` | 1355 | Motif sélectionné | **(a)** disqualify | Disqualify form |
| `disqualifyModalError` | 1356 | Erreur disqualify | **(a)** disqualify | Disqualify dialog |
| `orderDetailsModalOrder` | 1357 | Commande détails | **(a)** details dialog | `CodOrderDetailsDialog` |
| `blacklistBusy` | 1358 | Toggle blacklist in flight | **(a)** details | Details dialog |

### 2.2 `useRef`

| Ref | Lignes | Rôle | Classe |
|-----|--------|------|--------|
| `confirmationsSnapshotRef` | 1266–1269 | Snapshot pour optimistic / `persistCodConfirmation` | **(b)** — évite stale closures |
| `purchaseReasonsHydratedRef` | 1296 | Hydratation one-shot settings | **(a)** settings |
| `manualOrderSettingsHydratedRef` | 1297 | idem | **(a)** |
| `markMenuHydratedRef` | 1298 | idem | **(a)** |
| `disqualMenuHydratedRef` | 1299 | idem | **(a)** |
| `markMenuScrollRef` | 1300 | Scroll section mark menu | **(a)** settings |
| `disqualMenuScrollRef` | 1301 | Scroll disqual | **(a)** settings |
| `purchaseReasonsScrollRef` | 1302 | Scroll motifs achat | **(a)** settings |
| `codSettingsRowFocusRef` | 1303–1305 | Focus row après ajout | **(a)** settings |
| `stockPreviewSeqRef` | 1306 | Annule previews stock obsolètes | **(a)** confirm |
| `codMarkMenuSaveInFlightRef` | 1308–1309 | Anti double-clic Marquer | **(b)** table status column |
| `skipNextCodConfirmationsSyncFromQueryRef` | 1310 | Évite double sync query→state | **(b)** query/cache bridge |
| `persistCodSnapshotRef` | 2027–2030 | Ref stable vers `persistCodConfirmation` | **(b)** handlers async |
| `stockPrefetchHoverTimerRef` | 2684–2691 | Debounce hover warm stock | **(a)** confirm column |

### 2.3 `useMemo` dérivés importants (pas de state — **(c)**)

| Memo | Lignes | Notes |
|------|--------|-------|
| `initialCodPeriod` | 1282 | OK en useMemo |
| `fulfillmentChannelIntegrationId` | 1325–1331 | Dérivé channelIntegrationsQ + shop |
| `enabledMarkOptions` / `enabledDisqualReasonOptions` | 1441–1472 | Dérivé `codSettings` |
| `*Dirty` flags settings | 1474–1504 | Dérivé comparaison sérialisée |
| `codOrdersQueryKey` | 1597–1624 | Doit rester synchronisé avec query |
| `codTableRows` | 1772–1820 | **Lourd** — doublon merge + pin |
| `displayedRowIds`, `exportRows*` | 1821–1890 | Dérivé table + selection |
| Pagination derived (`safePage`, `displayPageCount`, …) | 1750–1769 | Dérivé query + cursor state |
| `confirmModalDeliveryUiOptions` | 2517–2535 | Dérivé order + tenant options |
| `pagedOrderIdsKey` | 2970 | Clé effect sync delivery |

### 2.4 Hook externe `useCodTableColumnLayout`

État layout colonnes (ordre, visibilité, largeurs) — déjà extrait dans `@/lib/cod-table-column-layout`. Le composant page ne doit pas dupliquer cet état.

---

## 3. QUERIES

**Pas de `useMutation`** — toutes les écritures passent par `upsertCodConfirmation` / `patchCodAppSettings` / `setCustomerBlacklist` + mises à jour manuelles du cache `queryClient`.

| Query | Clé | Lignes | `queryFn` | Consommateurs |
|-------|-----|--------|-----------|---------------|
| `channelIntegrationsQ` | `channelIntegrationsQueryKey(tenantId)` | 1317–1323 | `listInventoryChannelIntegrations` | `fulfillmentChannelIntegrationId` → effect `getFulfillmentAppSettings` |
| **`ordersQuery`** | `['cod-orders', shop, page, pageCursor, pageSize, debouncedSearch, codStatusFilter, financialFilter, codPaymentFilter, periodFrom, periodTo]` | 1709–1738 | `listCodOrdersTablePage` + `listCodConfirmations` | Toolbar refresh, table data, pagination, sync `confirmationsByOrderId`, export, effects |

**Cache writes (hors query):**

| Helper | Lignes | Usage |
|--------|--------|-------|
| `patchCodOrdersQueryCache` | 1626–1655 | Optimistic : met à jour `confirmations` + retire ligne si filtre statut |
| `patchOrderWarehouseInCodCache` | 1657–1670 | Post-confirm warehouse |
| `revertCodOptimisticOnError` | 1673–1707 | Rollback |
| `queryClient.setQueriesData({ queryKey: ['cod-orders'] })` | 2159–2168 | Blacklist toggle (patch partiel `data` seulement) |
| `invalidateQueries(codOrdersQueryKey)` | 2360, 1677 | Manual order created, revert sans snapshot |

**Settings load (pas RQ):** `loadCodSettings` L1360 — `getCodAppSettings` ; fulfillment L1404–1434 — `getFulfillmentAppSettings`.

---

## 4. EXTRACTION PLAN (ordre : plus facile → plus risqué)

Structure cible:

```
merchant-app/src/pages/cod-confirmations/
  CodConfirmationsPage.tsx          # orchestrateur mince
  lib/
    cod-export.ts                   # L189–238
    cod-labels.ts                   # labels, badges, filters
    cod-optimistic.ts               # mergeOptimisticCodConfirmation
    cod-table-rows.ts               # codTableRowPinned, buildCodTableRows
    cod-settings-ui.ts              # derive*ForUi, serialize*ForCompare
    cod-api-errors.ts               # parseInsufficientStockPayload, etc.
  hooks/
    useCodOrdersQuery.ts            # ordersQuery + key + sync confirmations
    useCodConfirmationsState.ts     # confirmations map + patch/revert helpers
    useCodSettings.ts               # load + local drafts + saves (super-admin)
    useCodFulfillmentSettings.ts
  components/
    CodPageHeader.tsx               # useLayoutEffect shop + manual + settings btn
    CodToolbar.tsx                  # L3118–3393 in-card filters + export
    CodTable.tsx                    # shell table + header DnD
    CodTableRow.tsx                 # une ligne (single | doublon_group)
    CodTablePagination.tsx          # L4443–4591
    CodEmptyState.tsx
    dialogs/
      CodSettingsDialog.tsx         # L4598–5331
      CodScheduleCallbackDialog.tsx # L5389–5497
      CodDisqualifyDialog.tsx       # L5499–5616
      # CodConfirmOrderDialog, CodOrderDetailsDialog — déjà externalisés
```

### Étape 1 — Pure functions → `lib/` (risque: **faible**)

| Extraction | Source | Props/deps | State emporté | Risque |
|------------|--------|------------|---------------|--------|
| `cod-export.ts` | L189–238 | aucun | aucun | **Faible** |
| `cod-labels.ts` | L414–921, 896–921 | types Shopify/COD | aucun | **Faible** |
| `cod-optimistic.ts` | L717–882 | — | aucun | **Faible** |
| `cod-settings-ui.ts` | L1054–1140, 1080–1122 | `CodAppSettings` | aucun | **Faible** |
| `cod-api-errors.ts` | L1142–1232 | — | aucun | **Faible** |

**Build:** imports inchangés côté page ; tests unitaires possibles sur pure functions.

### Étape 2 — `CodTablePagination` (risque: **faible**)

| Source | L4443–4591 |
| Props | `totalOrders`, `safePage`, `perPageResolved`, `pageSize`, `displayPageCount`, `displayCurrentOneBased`, `cursorStack`, `pageCursor`, `hasNext`, `nextCursor`, `isFetching`, callbacks `onPageSizeChange`, `onNavigate` |
| State emporté | aucun (controlled) |
| Risque | **Faible** — UI isolée, même pattern que PackPick/Purchases |

### Étape 3 — `CodEmptyState` + error banners (risque: **faible**)

| Source | L3400–3457 |
| Props | `tableErrorBanner`, `isStoreConnectionBanner`, `stockMappingWarning`, `onResetFilters` |
| Risque | **Faible** |

### Étape 4 — Dialogs inline → `dialogs/` (risque: **faible–moyen**)

| Composant | Source | Props principales | State emporté |
|-----------|--------|-------------------|---------------|
| `CodScheduleCallbackDialog` | L5389–5497 | `order`, `draftAt`, `error`, `saving`, `onSubmit`, `onClose` | `scheduleModalOrder`, `scheduleDraftAt`, `scheduleError` → **dans dialog** si on passe `open` + handlers |
| `CodDisqualifyDialog` | L5499–5616 | `order`, `reasonSlug`, `options`, `error`, `onSubmit` | idem disqualify state |
| `CodSettingsDialog` | L4598–5331 | `open`, `settings`, `*Local` drafts, save handlers, scroll refs | **~15 state/refs settings** — gros mais isolé super-admin |

Risque: **faible** pour schedule/disqualify ; **moyen** pour settings (formulaires multiples, scroll focus, dirty flags).

### Étape 5 — `CodToolbar` (risque: **moyen**)

| Source | L3118–3393 (+ colonnes L3275–3392) |
| Props | Tous les filtres (controlled), `columnOrder`, `visibleColumnOrder`, `setColumnHidden`, `resetLayout`, `isCustomLayout`, `exportRowsForAction`, `ordersQuery.isFetching`, `onRefresh` |
| State emporté | Aucun si fully controlled depuis page |
| Risque | **Moyen** — nombreux callbacks ; ne pas casser debounce search |

### Étape 6 — `buildCodTableRows` hook (risque: **moyen**)

| Source | L1772–1820 |
| Nouveau | `useCodTableRows(pagedOrders, confirmationsByOrderId)` |
| Risque | **Moyen** — logique doublon subtile ; bien tester |

### Étape 7 — `useCodOrdersQuery` hook (risque: **moyen–élevé**)

| Source | L1597–1747, effects L1913–1930 |
| Emporte | `codOrdersQueryKey`, `ordersQuery`, sync effect, pagination reset effects |
| Risque | **Moyen–élevé** — query key doit rester identique ; `keepPreviousData` |

### Étape 8 — `useCodConfirmationsState` (risque: **élevé**)

| Source | L1265–1269, 1626–1707, 1977–2143, handlers optimistic |
| API proposée | `{ confirmationsByOrderId, getConf, patchOptimistic, persist, revert }` |
| Risque | **Élevé** — cœur métier ; `confirmationsSnapshotRef` + `skipNextCodConfirmationsSyncFromQueryRef` |

### Étape 9 — `CodTableRow` + `CodTable` (risque: **très élevé**)

| Source | L3470–4441 (surtout L3618–4438 `cellContent`) |
| Props row | `row: CodTableRow`, `conf`, `order`, settings labels, `enabledMarkOptions`, handlers: `updateStatus`, `openConfirm`, `openSchedule`, `openDisqualify`, `openDetails`, `savingOrderId`, `markStatusMenuOrderId`, … |
| State emporté | `markStatusMenuOrderId` peut rester dans row ou remonter |
| Risque | **Très élevé** — ~800 lignes JSX, closures sur 20+ handlers, `cellClass`/`cellContent` imbriqués |

**Stratégie recommandée pour l’étape 9:**

1. Extraire d’abord **sous-composants par colonne** : `CodCallColumn`, `CodConfirmColumn`, `CodStatusMarkMenu`, `CodDeliveryBadge` (dans `columns/`).
2. Puis `CodTableRow` mince qui compose les colonnes selon `visibleColumnOrder`.
3. Garder `CodTable` responsable du header DnD/resize seulement.

### Étape 10 — `useCodConfirmFlow` (confirm modal orchestration) (risque: **élevé**)

| Source | L2542–2968, L2972–3036 |
| State | `confirmModalOrder`, `confirmOpenSeq`, stock preview *, warehouse * |
| Risque | **Élevé** — race `stockPreviewSeqRef`, `queueMicrotask` persist, interaction cache |

### Étape 11 — Page orchestrateur final (risque: **moyen**)

Réduire `CodConfirmationsPage.tsx` à ~200–400 lignes : guards, composition, providers éventuels.

**Option architecture (phase 2):** `CodConfirmationsProvider` context pour `confirmationsByOrderId` + `patchCodOrdersQueryCache` afin d’éviter prop-drilling vers `CodTableRow`.

---

## 5. RED FLAGS

### 5.1 Double source de vérité confirmations

- **`ordersQuery.data.confirmations`** ET **`confirmationsByOrderId` state** (L1265, sync L1740–1747).
- Optimistic updates écrivent les deux via `patchCodOrdersQueryCache` + `setConfirmationsByOrderId`.
- **`skipNextCodConfirmationsSyncFromQueryRef`** (L1310) : si mal géré après extraction, risque de **écrasement optimistic** ou **désync table**.

**Règle:** toute extraction de row/modal doit passer par une API unique (`patchConfirmation(orderId, row)`).

### 5.2 `confirmationsSnapshotRef` + `persistCodSnapshotRef`

- Handlers async (`updateStatus`, `submitConfirmModal`) lisent le snapshot **au moment du clic**, pas le state React courant (L2037, L2872).
- **`submitDisqualify` L2114** utilise `confirmationsByOrderId[key]` directement (pas snapshot) — **incohérence** à ne pas reproduire.

### 5.3 Effect sync delivery forcé (L2972–3036)

- Boucle async sur **`pagedOrders`** avec mutations `persistCodConfirmation` sans dépendre de `confirmationsByOrderId` (eslint-disable deps).
- **`pagedOrderIdsKey`** + `ordersQuery.dataUpdatedAt` — peut re-déclencher sur refetch.
- **Danger:** extraire dans un hook sans reproduire exactement les deps → boucles PATCH ou writes en double.

### 5.4 Cache patch blacklist (L2159–2168)

- `setQueriesData` sur `{ queryKey: ['cod-orders'] }` met à jour **`data`** mais **pas `confirmations`** — patch partiel intentionnel mais fragile si shape query change.

### 5.5 `cellContent` closures (L3618–4438)

- Fonctions **`cellClass` / `cellContent` définies inside `.map`** → nouvelles références chaque render → difficile à mémoïser.
- **`scheduleStockPreviewWarm`** sur hover confirm — timer ref global.

### 5.6 Settings modal wrapper (L3106)

- **`DialogPrimitive.Root` englobe toute la page** (card + table), pas seulement le dialog — structure Radix inhabituelle. Extraction settings doit **ne pas** casser le portal/overlay z-index.

### 5.7 Prop-drilling profond vers row

Une ligne de table a besoin de **>25 props** si extraite naïvement : `codSettings`, `fulfillmentSettings`, `enabledMarkOptions`, `enabledDisqualReasonOptions`, `tenantCodDeliveryOptions`, `deferInterneExterneToPackPick`, handlers persist, etc.

→ Introduire **`CodRowActionsContext`** ou passer un objet `rowActions` stable via `useMemo` + `useCallback` bundle.

### 5.8 Pagination curseur + filtre statut

- `patchCodOrdersQueryCache` retire la ligne si statut ne match plus filtre (L1633–1650) — l’agent peut croire la ligne « disparue » après marquage ; comportement voulu mais sensible aux extractions de row keys.

### 5.9 Pas de tests automatisés visibles

Régression probable sur : doublon grouping, pin rappel dû, call-cap auto-disqualify, confirm + warehouse patch.

**Recommandation:** ajouter tests unitaires sur `buildCodTableRows` et `mergeOptimisticCodConfirmation` **avant** étape 9.

### 5.10 Fichiers déjà extraits (ne pas re-découper)

- `@/components/cod-confirm-order-dialog` — dialog confirm riche
- `@/components/cod-order-details-dialog` — détails + blacklist
- `@/components/cod/create-manual-cod-order` — CTA header
- `@/lib/cod-table-column-layout` — layout colonnes

---

## 6. Métriques de succès post-split

| Métrique | Cible |
|----------|-------|
| `CodConfirmationsPage.tsx` | < 400 lignes |
| Plus gros fichier enfant | < 600 lignes (`CodTableRow` ou `CodSettingsDialog`) |
| Module `lib/` | 100 % fonctions pures testables |
| Régression UX | Zéro changement visible agent (mêmes raccourcis, mêmes optimistic) |
| Build | `npm run build` vert après chaque étape |

---

## 7. Ordre de commits suggéré (1 PR par étape 1–4, puis 5–7, puis 8–11)

1. `refactor(cod): extract pure lib helpers from CodConfirmationsPage`
2. `refactor(cod): extract CodTablePagination and empty/error banners`
3. `refactor(cod): extract schedule and disqualify dialogs`
4. `refactor(cod): extract CodSettingsDialog`
5. `refactor(cod): extract CodToolbar`
6. `refactor(cod): extract useCodTableRows hook`
7. `refactor(cod): extract useCodOrdersQuery hook`
8. `refactor(cod): extract confirmations state hook`
9. `refactor(cod): extract column cells then CodTableRow`
10. `refactor(cod): extract confirm flow hook`
11. `refactor(cod): slim CodConfirmationsPage orchestrator`

---

## 8. Phase 2 follow-ups

1. **`buildCodTableRows` row-wrapper identity** — Aujourd’hui, chaque rebuild (ex. update optimiste sur une seule confirmation) recrée **tous** les wrappers `CodTableRow` ; le `React.memo` sur `CodTableRow` est donc peu efficace sur le chemin optimistic. Optimisation future : préserver l’identité du wrapper pour les paires `(order, conf)` inchangées. **WARNING :** si implémenté, le comparateur custom de `CodTableRow` **doit** ajouter un check d’identité sur `row.order` (audit comparateur — § étape 9) ; sinon les lignes peuvent afficher un `order` stale (ex. `blacklisted_customer`, warehouse cache) alors que `row` et `conf` refs sont stables.

2. **`setConfirmationsByOrderIdRef` bridge** — La page relie `useCodOrdersQuery` ↔ `useCodConfirmationsState` via une ref assignée en render (`setConfirmationsByOrderIdRef.current = setConfirmationsByOrderId`). Fusionner dans un seul hook ou un provider (étape 11 / `CodConfirmationsProvider`) pour supprimer le câblage impératif et l’ordre d’appel des hooks.

3. **`submitDisqualify` snapshot inconsistency (red flag 5.2)** — `submitDisqualify` lit `confirmationsByOrderId[key]` au lieu de `confirmationsSnapshotRef` comme les autres handlers ; un `// TODO(red flag 5.2)` est en place. Corriger en Phase 2 en alignant sur le snapshot (ou documenter explicitement si le comportement différé est voulu).

---

*Ce document est le contrat pour le travail d’extraction. Toute PR qui dévie (nouveau state global, changement query key, modification optimistic) doit mettre à jour ce plan.*
