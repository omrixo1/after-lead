# Audit performance — Frontend ERP (`merchant-app/`)

**Date audit initial :** 2026-06-11  
**Dernière mise à jour :** 2026-05-18  
**Stack :** Vite 8, React 19, Rolldown bundler, Tailwind v4, React Router 7, TanStack Query 5  
**Périmètre :** `merchant-app/src/` — 258+ fichiers `.tsx`  
**Méthode :** `npm run build` production, analyse `dist/assets/`, `rollup-plugin-visualizer` → [`stats.html`](stats.html).

---

## État d’avancement (correctifs)

| # | Item (§7) | Statut | Commit(s) |
|---|-----------|--------|-----------|
| 1 | Lazy `AppLayout` hors login | **DONE** | `161fde3` |
| 2 | Fallback idea-dump minimal | **DONE** | `f1c057e` |
| 3 | jsPDF/xlsx dynamic (Purchases) | **DONE** | `fe7360a` |
| 4 | Ask AI mount différé | **DONE** | `0774055` |
| 5 | Builder bridge routes `/websites` only | **DONE** | `d9d01ee` |
| 6 | Polling intégrations | **BACKLOG** | — |
| 7 | PackPick virtualisation | **DONE** | `4691e66` |
| 8 | Purchases pagination serveur | **DONE** | `7592593` (virtual client) · `50fad3c` (`useInfiniteQuery`, `work-purchases-queries`) · backend cursor API (`work-purchases` service/controller/dto) |
| 9 | Dashboard KPI recharts lazy | **BACKLOG** | — |
| 10 | pptx-preview allègement | **BACKLOG** | — |
| 11 | Polices idea-dump réduites | **BACKLOG** | — |
| 12 | Inventory virtualisation | **DONE** | `728f1fa` (toujours virtualiser) |
| 13 | `manualChunks` vendors | **BACKLOG** | — |
| 14 | CodConfirmationsPage monolithe | **PARTIAL** | split `bf037bc`…`225422f` → **1 353 lignes** ; perf interaction à valider |
| 15 | Mega-pages Delivery / Shopify / Hr | **BACKLOG** | — |
| 16 | CSS Tailwind monolithique | **BACKLOG** | — |
| 17 | Compression statique gzip/brotli | **DONE** | `436c002` |
| 18 | TipTap extensions lazy | **BACKLOG** | — |

**Non listé dans l’audit initial :** tests vitest COD (`bf037bc`), hooks/query cache COD (`45e10be`…`560a1f2`).

---

## Synthèse exécutive

L’application **n’est pas monolithique au chargement route** (la majorité des pages sont en `React.lazy`). **Depuis `161fde3`**, `AppLayout` est lazy — le bundle login est allégé (re-mesurer avec `stats.html`). Les quick wins §7 #1–5 et #17 sont livrés ; voir tableau « État d’avancement ».

Les **6 chunks > 500 KB** signalés par Vite concentrent les vrais poids : **pptx-preview (1,2 MB)**, **index (697 KB)**, **idea-dump TipTap (506 KB)**, **xlsx / pdfjs / jspdf**, et **Dashboard KPIs Confirmation (309 KB, recharts)**. Aucune stratégie `manualChunks` (#13 **BACKLOG**) ; compression build gzip + brotli statique livrée (`436c002`, #17 **DONE**).

---

## 1. Analyse bundle

### Totaux production (`dist/assets/`)

| Métrique | Valeur |
|----------|--------|
| Fichiers JS | **176** |
| JS total (brut) | **6 178 KB** (~6,0 MB) |
| JS total (gzip recalculé) | **1 858 KB** (~1,81 MB) |
| CSS principal `index-*.css` | **373 KB** brut / **~49 KB** gzip |
| `dist/` total | **~10 MB** (JS + CSS + fonts + assets) |
| Fichiers `.woff2` | **43** — **1 111 KB** total |

### Top 10 chunks applicatifs (brut → gzip)

| # | Chunk | Brut | Gzip | Contenu probable |
|---|--------|------|------|------------------|
| 1 | `pptx-preview.es-*.js` | 1 198 KB | 376 KB | `pptx-preview` (Drive / vignettes PPTX) |
| 2 | `index-*.js` | 696 KB | 210 KB | React, Router, Query, Radix, **AppLayout shell**, auth, navigation |
| 3 | `idea-dump-compose-view-*.js` | 494 KB | 150 KB | TipTap + extensions + toolbar compose |
| 4 | `xlsx-*.js` | 415 KB | 136 KB | SheetJS `xlsx` (exports / preview) |
| 5 | `pdf-*.js` | 400 KB | 118 KB | `pdfjs-dist` (preview PDF Drive) |
| 6 | `lib-*.js` | 392 KB | 94 KB | Mammoth, JSZip, dépendances partagées lazy |
| 7 | `jspdf.es.min-*.js` | 390 KB | 125 KB | jsPDF (+ chaîne html2canvas pour certains exports) |
| 8 | `DashboardConfirmationKpisPage-*.js` | 301 KB | 90 KB | **recharts** + grille KPI confirmation |
| 9 | `html2canvas-*.js` | 195 KB | 45 KB | Export idea-dump / PDF raster |
| 10 | `CodConfirmationsPage-*.js` | 161 KB | 38 KB | Page COD (code app, pas une lib isolée) |

Vite signale **6 warnings** `chunk > 500 KB` à chaque build (seuil par défaut 500 KB).

### Top 20 dépendances lourdes (node_modules + chunk de sortie)

| Dépendance | Taille disque `node_modules` | Présence bundle | Gzip chunk associé | Verdict |
|------------|------------------------------|-----------------|-------------------|---------|
| **pptx-preview** | 1,8 MB | Chunk dédié + Drive | **376 KB** | Suspect #1 — chargé à l’usage Drive, mais chunk énorme |
| **lucide-react** | 38 MB (source) | Tree-shaken dans index + pages | (dans index) | OK si imports nommés ; ~15 icônes dans `navigation.ts` |
| **pdfjs-dist** | 35 MB | `pdf-*.js` | **118 KB** | Preview PDF Drive uniquement (dynamic) |
| **jspdf** | 28,8 MB | `jspdf.es.min-*.js` + refs | **125 KB** | Exports PDF (souvent `import()` mais `work-purchases-export.ts` importe en **statique**) |
| **recharts** | 8,5 MB | `DashboardConfirmationKpisPage` | **~90 KB** (chunk entier) | Charts KPI confirmation ; pas dans chunk Dashboard analytics principal |
| **@tiptap/** (15+ pkgs) | 8,1 MB | `idea-dump-compose-view` | **150 KB** | Éditeur riche — bien isolé en lazy route |
| **xlsx** | 7,2 MB | `xlsx-*.js` | **136 KB** | Exports + preview tableurs |
| **html-to-docx** | 4,8 MB | Probablement idea-dump / export | (dans compose ou lib) | Export DOC — vérifier lazy |
| **html2canvas** | 4,4 MB | Chunk dédié | **45 KB** | Raster export |
| **mammoth** | 2,5 MB | `lib-*.js` | (dans lib 94 KB) | Preview DOC — `import('mammoth')` |
| **@dnd-kit/** | 2,2 MB | `sortable.esm-*.js` + index | **14,5 KB** sortable | Onglets layout (`LayoutTabStrip`) — **dnd-kit lié au shell** |
| **jszip** | 1,9 MB | `jszip.min-*.js` | **28 KB** | Drive / PPTX / imports |
| **@tanstack/react-query** | 1,7 MB | `index-*.js` | (dans index) | Normal — global |
| **radix-ui** | ~100 KB | `index-*.js` | (dans index) | shadcn primitives |
| **@fontsource/** (28 imports) | ~977 KB woff2 build | CSS idea-dump | **977 KB** fonts non-Nunito | **Pas sur login** — chargés avec `idea-dump-compose-view-*.css` |
| **@phosphor-icons/react** | (modéré) | Drive icons chunk | — | Imports `/dist/icons/*` — OK |
| **moment / date-fns / dayjs** | — | **Absent** | — | Dates natives `Intl` / ISO |
| **lodash (full)** | — | **Absent** | — | — |
| **recharts** (Dashboard analytics) | — | `DashboardPage` 58 KB gzip | Charts via `MetricsSpreadsheetGrid` — **pas de recharts dans grep DashboardPage chunk** (grille custom) |

Visualisation interactive : ouvrir [`stats.html`](stats.html) (généré via `rollup-plugin-visualizer`, non commité).

---

## 2. Code splitting / lazy loading

### Y a-t-il du `React.lazy` ?

**Oui — modèle dominant pour les pages.** `router.tsx` utilise `lazyWithRetry` (wrapper autour de `React.lazy` + reload chunk) pour **~45 entrées de pages**.

Autres lazy :
- `SettingsPage` : 4 onglets (`SettingsGeneralTab`, `Fulfillment`, `Integrations`, `Developer`)
- `AnalyticsDashboard` : 4 panneaux (`AnalyticsRevenueCascade`, `FulfillmentBreakdownSection`, `BeRoas`, `Meta`)
- `IdeaDumpLayout` : `IdeaDumpComposeView`
- `AppLayout` : `LayoutTabStrip` seulement

### Imports **eager** dans `router.tsx` (impact first paint)

| Module | Effet |
|--------|--------|
| `AppLayout` | **Tout le shell** (sidebar, topbar, `FulfillmentNavigationProvider`, `AskAiHostProvider`, `registerBuilderBridgeListeners`, navigation Lucide) dans le graphe du chunk `index` |
| `LoginPage` | Normal pour `/login` |
| `IdeaDumpFolderRouteFallback` | Tire `idea-dump-folder-page-skeleton` → `idea-dump-note-card` → **`idea-dump-constants`** (preload ~2 KB gzip mais mauvais couplage) |
| `RouteErrorFallback`, `PageLogoLoader` | Léger |

### Première peinture `/login` — qu’est-ce qui est téléchargé ?

| Ressource | Gzip approx. | COD / idea-dump / PPTX / charts ? |
|-----------|--------------|-----------------------------------|
| `index-*.js` | **210 KB** | **Non** COD/TipTap/PPTX, **mais oui** shell AppLayout |
| `utils-*.js` + preloads | **~8 KB** | `academy-ui`, `mock-store-sync` (via `builder-bridge` dans AppLayout), `idea-dump-constants` |
| `index-*.css` | **49 KB** | Tailwind complet + **Nunito** `@import` global |
| Polices Nunito (5 woff2) | **134 KB** | Global |
| **Total typique login** | **~400 KB** | — |

**Non téléchargé sur login** (chunks lazy séparés) :
- `CodConfirmationsPage` (161 KB / 38 gzip) — uniquement sur `/cod-confirmations`
- `idea-dump-compose-view` (494 KB / 150 gzip) — workspace hub compose
- `pptx-preview` (1,2 MB / 376 gzip) — Drive / preview PPTX
- `DashboardConfirmationKpisPage` (301 KB / 90 gzip) — `/dashboard/confirmation`

### Table des routes (import style)

| Route | Composant | Import |
|-------|-----------|--------|
| `/login` | `LoginPage` | **Eager** |
| `/auth/google/callback` | `GoogleCallbackPage` | Lazy |
| `/no-workspace` | `NoWorkspacePage` | Lazy |
| `/` → redirect | — | — |
| `/dashboard` | `DashboardPage` | Lazy |
| `/dashboard/livraison` | `DashboardJustMetricPlaceholderPage` | Lazy |
| `/dashboard/confirmation` | `DashboardConfirmationKpisPage` | Lazy |
| `/drive-et-notes/*` | `WorkspaceHubLayout` + enfants | Lazy (nested Suspense) |
| `/recent` | `RecentWorkspacePage` | Lazy |
| `/inventory` | `InventoryPage` | Lazy |
| `/purchases` | `PurchasesPage` | Lazy |
| `/sales` | `ShopifyOrdersPage` | Lazy |
| `/cod-confirmations` | `CodConfirmationsPage` | Lazy |
| `/pack-pick` | `PackPickPage` | Lazy |
| `/delivery` | `DeliveryPage` | Lazy |
| `/clients` | `CrmPage` | Lazy |
| `/finance` | `FinancePage` | Lazy |
| `/hr` | `HrPage` | Lazy |
| `/returns` | `ReturnsPage` | Lazy |
| `/products` | `ProductsPage` | Lazy |
| `/settings/:section` | `SettingsPage` | Lazy (+ tabs lazy) |
| `/integrations/*` | pages intégrations | Lazy |
| `/meta-ads` | `MetaAdsPage` | Lazy |
| `/websites/*` | `WebsitesHubLayout` + enfants | Lazy |
| `/wallet` | `WalletPage` | Lazy |
| `/history` | `HistoryPage` | Lazy |
| Shell authentifié | `AppLayout` | **Eager** (parent de toutes les routes `/`) |

---

## 3. Composants lourds / coût render

### Top 15 fichiers par lignes

| Lignes | Fichier |
|--------|---------|
| 5 635 | `pages/CodConfirmationsPage.tsx` |
| 2 077 | `pages/DeliveryPage.tsx` |
| 1 833 | `pages/ShopifyOrdersPage.tsx` |
| 1 742 | `pages/HrPage.tsx` |
| 1 716 | `pages/InventoryPage.tsx` |
| 1 463 | `pages/CatalogPage.tsx` |
| 1 402 | `pages/settings/SettingsFulfillmentTab.tsx` |
| 1 398 | `pages/PackPickPage.tsx` |
| 1 213 | `pages/PurchasesPage.tsx` |
| 1 175 | `pages/ReturnsPage.tsx` |
| 974 | `components/cod-confirm-order-dialog.tsx` |
| 970 | `components/analytics/metrics-spreadsheet-grid.tsx` |
| 906 | `pages/integrations/MetaIntegrationsPage.tsx` |
| 888 | `pages/settings/SettingsGeneralTab.tsx` |
| 861 | `pages/HistoryPage.tsx` |

`CodConfirmationsPage` : **~53 `useState`**, **~33 `useMemo`/`useCallback`** — composant monolithique à fort risque de re-renders en cascade.

### Tableaux / listes — virtualisation

*Mis à jour après `4691e66`, `7592593`, `728f1fa`, `50fad3c` (pagination Purchases).*

| Page / composant | Virtualisation | Détail |
|------------------|----------------|--------|
| **InventoryPage** | **Oui (toujours)** | `728f1fa` — `@tanstack/react-virtual` sur tout le catalogue filtré |
| **PackPickPage** | **Oui** | `4691e66` — virtualise le flatten infinite-scroll (pages déjà chargées) |
| **PurchasesPage** | **Oui** | `7592593` — virtualisation client · `50fad3c` — `useInfiniteQuery` 50/page, scroll infini + « Charger plus » ; API cursor `GET /work-purchases?limit=&cursor=` |
| **CodConfirmationsPage** | **Non** | Post-split **1 353 lignes** ; pagination serveur, toutes lignes page dans DOM — **BACKLOG** |
| **ShopifyOrdersPage** | **Non** | Pagination serveur, toutes lignes page dans `<TableBody>` |
| **ReturnsPage** | **Non** | `limit: 40` par page, toutes lignes rendues |
| **HistoryPage** | **Non** | `limit: pageSize` (défaut 25), paginé serveur |
| **HrPage** | **Non** | Tables employés + audit (`limit: 100`) |
| **DeliveryPage** | **Non** | Table grande (~2 000 lignes fichier) |
| **CrmPage**, **ProductsPage**, **CatalogPage** | **Non** | `<TableBody>` + `.map` |

**`useVirtualizer` :** Inventory, PackPick, Purchases (3 pages).

### Problèmes de re-render probables

| Problème | Evidence |
|----------|----------|
| **Shell global lourd** | `AppLayout` wraps `FulfillmentNavigationProvider` + `AskAiHostProvider` — tout re-render authentifié |
| **Ask AI toujours monté** | `AskAiHostProvider` rend `AskAiChatProvider` + panneaux (même fermés) sur **chaque** page authentifiée ; `useAskAiChat` charge localStorage au mount |
| **Fulfillment context** | 3 queries au boot (`channel-integrations`, `pack-pick-has-active`, `returns-has-active`) — waterfall : les 2 dernières attendent `integrationsQ.data` |
| **Pas de `memo` sur lignes PackPick** | `PackPickOrderRow` non mémoïsé dans grep page |
| **Mega-composant COD** | 5 635 lignes, dizaines d’états — tout filtre/action peut re-render la page entière |
| **StrictMode** | `main.tsx` — double render en **dev** uniquement |
| **Inline handlers** | Pattern généralisé dans pages data (toolbar, menus) — coût modéré vs taille DOM |

---

## 4. Data fetching (React Query)

### Defaults globaux (`lib/query-client.ts`)

```ts
staleTime: 60_000
gcTime: 10 * 60_000
refetchOnWindowFocus: false
retry: 1
```

La plupart des `useQuery` **héritent de 60 s** — pas de “refetch storm” au focus. Exceptions notables ci-dessous.

### Polling

| Fichier | Intervalle |
|---------|------------|
| `SettingsIntegrationsTab.tsx` | `refetchInterval: 60_000` (1 min) |

### Queries sans `staleTime` explicite

**~30 fichiers** avec `useQuery` ; beaucoup s’appuient sur le default 60 s. Pas de liste exhaustive nécessaire — le default est raisonnable.

### Listes non bornées / risque volume

| Endpoint / page | Evidence |
|-----------------|----------|
| **PurchasesPage** | `useWorkPurchases` (`useInfiniteQuery`, 50/page, cursor) — `7592593` · `50fad3c` |
| **AnalyticsDashboard** | `getAnalyticsProducts` — pas de `limit` côté client |
| **InventoryPage** | `listInventoryLevels` avec `cursor`/`limit` optionnels — virtualisation partielle |
| **PackPickPage** | Infinite scroll 50/page — **accumulation** côté client |
| **HrPage** audit modal | `listAuditLogs({ limit: 100 })` |

### Duplication / dédup Query

`channelIntegrationsQueryKey(tenantId)` partagé entre :
- `fulfillment-navigation-context.tsx` (shell — **toujours actif**)
- `PackPickPage`, `CodConfirmationsPage`, `AnalyticsDashboard`, `DashboardConfirmationKpisPage`, `FinancePage`, `SettingsIntegrationsTab`, `SettingsFulfillmentTab`

**Dédup OK** via même `queryKey` + `staleTime: 5 min` (`CHANNEL_INTEGRATIONS_STALE_MS`).

### Waterfalls

1. **FulfillmentNavigationProvider** : `integrationsQ` → puis `packPickActiveQ` / `returnsActiveQ` (`enabled: hasActiveQueriesEnabled`)
2. **CodConfirmationsPage** : multiples queries parallèles au mount (confirmations + orders table) — à valider réseau, mais pas séquentiel évident dans le code
3. **Settings** : onglets lazy — OK

---

## 5. Assets

### Polices

| Source | Poids build | Chargement |
|--------|-------------|------------|
| `@fontsource-variable/nunito` dans `index.css` | **134 KB** (5 woff2) | **Global** — toutes les pages |
| `styles/idea-dump-editor-fonts.css` | **977 KB** (38 woff2) | **28 `@import` @fontsource** — lié au CSS chunk `idea-dump-compose-view-*.css` (~13 KB), **pas au login** |
| Familles idea-dump | Inter, Geist, Roboto, Open Sans, Poppins, DM Sans, Montserrat, Raleway, Source Sans, Lora, Merriweather, Playfair, Amiri, Roboto Mono + **9 familles arabes** | Éditeur TipTap uniquement |

### Images / icônes

- **Lucide** : imports nommés — tree-shaking OK
- **Phosphor** : 9 icônes ciblées (`drive-brand-file-icon.tsx`, sidebar `Gear`) — chunk Drive
- **SVG React** : `MetaLogo`, `file-pdf`, `file-ppt` — léger
- Pas d’images bitmap lourdes dans le bundle JS principal

### CSS

| Fichier | Brut |
|---------|------|
| `index-*.css` (Tailwind compilé) | **373 KB** / **49 KB gzip** |
| `idea-dump-compose-view-*.css` | 13 KB |
| Autres chunks CSS | < 2 KB chacun |

Le CSS principal inclut **toute** la surface Tailwind du projet (y compris classes des pages jamais visitées).

---

## 6. Configuration build (`vite.config.ts`)

| Option | État |
|--------|------|
| `manualChunks` / `rollupOptions.output.codeSplitting` | **Absent** — découpage 100 % automatique Rolldown |
| Compression (gzip/brotli assets) | **DONE** (`436c002`) — `vite-plugin-compression` (gzip) + plugin brotli custom au `closeBundle` |
| `chunkSizeWarningLimit` | Défaut **500 KB** → 6 warnings |
| `optimizeDeps` | React dedupe explicite |
| Production alias | `react-router` production build |
| Plugin mock API | `mockDashboardApiPlugin` — dev uniquement |

---

## 7. Plan de correctifs priorisé

Légende : **DONE** / **BACKLOG** / **PARTIAL** · gain : **Élevé / Moyen / Faible**

### Quick wins (< 1 jour)

| # | Problème | Statut | Commit | Gain |
|---|----------|--------|--------|------|
| 1 | Shell AppLayout lazy hors login | **DONE** | `161fde3` | Élevé |
| 2 | Fallback idea-dump minimal | **DONE** | `f1c057e` | Faible |
| 3 | jsPDF/xlsx dynamic Purchases | **DONE** | `fe7360a` | Moyen |
| 4 | Ask AI mount différé | **DONE** | `0774055` | Moyen |
| 5 | Builder bridge `/websites` only | **DONE** | `d9d01ee` | Faible |
| 6 | Polling intégrations | **BACKLOG** | — | Faible |

### Moyen terme (1–3 jours)

| # | Problème | Statut | Commit | Gain |
|---|----------|--------|--------|------|
| 7 | PackPick virtualisation | **DONE** | `4691e66` | Élevé |
| 8 | Purchases pagination serveur | **DONE** | `7592593` · `50fad3c` · backend cursor API | Élevé si >200 lignes |
| 9 | Dashboard KPI recharts lazy | **BACKLOG** | — | Moyen |
| 10 | pptx-preview allègement | **BACKLOG** | — | Élevé |
| 11 | Polices idea-dump 977 KB | **BACKLOG** | — | Moyen |
| 12 | Inventory virtualisation | **DONE** | `728f1fa` | Moyen |
| 13 | `manualChunks` vendors | **BACKLOG** | — | Moyen |

### Travail structurel (1–2 semaines)

| # | Problème | Statut | Commit | Notes |
|---|----------|--------|--------|-------|
| 14 | CodConfirmationsPage monolithe | **PARTIAL** | `bf037bc`…`225422f` | **1 353 lignes** ; `CodTableRow` memo ; virtualisation table **BACKLOG** |
| 15 | Mega-pages Delivery / Shopify / Hr | **BACKLOG** | — | Delivery ~2k lignes ; pas de virtualisation |
| 16 | CSS Tailwind monolithique | **BACKLOG** | — | `index.css` ~373 KB brut |
| 17 | Compression statique gzip/brotli | **DONE** | `436c002` | nginx / precompress assets |
| 18 | TipTap extensions lazy | **BACKLOG** | — | compose chunk ~494 KB |

---

## Annexes

### Commandes de reproduction

```bash
cd merchant-app
npm run build
# Analyse visuelle (génère ../stats.html)
node --input-type=module -e "
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { visualizer } from 'rollup-plugin-visualizer';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
await build({
  configFile: path.resolve(__dirname, 'vite.config.ts'),
  mode: 'production',
  plugins: [visualizer({ filename: path.resolve(__dirname, '../stats.html'), gzipSize: true })],
});
"
```

### Fichiers générés (non versionnés)

- `merchant-app/dist/` — build production
- `stats.html` — treemap bundle (racine repo)

---

## 8. Backlog performance (juin 2026)

### Livraison — source de vérité resolver

- [ ] **`backend/src/shopify/order-delivery-status.util.ts`** : source de vérité livraison (All Orders, COD, Delivery) — éviter toute logique label/code dupliquée côté frontend hors miroir `order-delivery-status.ts`. Matrice documentée en tête du fichier.

### FC fulfillment cycle (next, post-deploy)

- [ ] **[ROOT]** Ingest : `fulfillmentConfigId` (FK) et `fulfillmentActiveModesSnapshot` ne passent pas par le même résolveur. `channel.service.ts` L416–426 — `findFirst` + `orderBy: [{ channelIntegrationId: 'desc' }, { isDefault: 'desc' }]` → Postgres `DESC` = **NULLS FIRST** → la config **DEFAULT** (`channelIntegrationId=null`, `type=LIVRAISON_INTERNE`) gagne sur la config **boutique** ; le snapshot, lui, vient de `getFulfillmentSettings` / `resolveFulfillmentConfigRow` (canal d’abord). FK et snapshot → **deux rows** ; `fulfillmentConfigTypeForApi` retombe sur le `type` DEFAULT → INTERNE. **Fix** : ne pas patcher l’`orderBy` (`NULLS LAST` = fragile) — réutiliser `resolveFulfillmentConfigRow` pour `fulfillmentConfigId` **et** le snapshot (un seul chemin, une seule row). Livrer avec le stamp `executionFulfillmentType` (#1) pour les commandes routées. Ref : `channel.service.ts` L416–426 · `app-settings.service.ts` L691–704.
  - **Symptôme UI** : All Orders → filtre Logistique **Interne = tout**, **FC = rien** — commandes non confirmées (`executionFulfillmentType=null`) retombent sur `fulfillmentConfig.type` DEFAULT INTERNE.
  - **Décision produit** (trancher avant fix) : routage choisi à confirmation COD ; non confirmée = pas de type. **(A) Non assigné** jusqu’au routage — filtres/resolver matchent seulement `executionFulfillmentType` ou dispatch FC. **(B) Type provisoire** depuis config canal (fix [ROOT] d’abord), marqué provisoire. **Recommandation : (A)** — pas de repli `fulfillmentConfig.type` pour affichage/filtrage ; fix [ROOT] config reste pour commandes déjà routées.
- [ ] **[BUG]** Auto-dispatch FC : `executionFulfillmentType` jamais posé → `fulfillmentConfigTypeForApi` retombe sur `fulfillmentConfig.type` (`LIVRAISON_INTERNE`) → resolver branche Interne sur des commandes FC. Fix : stamp `executionFulfillmentType=FULFILLMENT_CENTER` dans `FulfillmentCenterDispatchService.tryAutoDispatchNewShopifyOrder` / `dispatchAfterCodConfirm` (`fulfillment-center-dispatch.service.ts` L143–150). Backfill commandes FC déjà dispatchées. Cause racine All Orders : FC affiché interne/canal. **Lié [ROOT] ci-dessus** — les deux fixes ensemble ou le fallback reste INTERNE.
- [ ] Resolver ne lit pas `fulfillmentCenterConfirmationMode` (`FulfillmentConfig` schema L892). Mode `FULFILLMENT_CENTER` (partenaire confirme) ne doit jamais afficher « En confirmation ». Ajouter le champ à `OrderDeliveryStatusInput` + miroir frontend.
- [ ] **Badge** : `DISTINCT fulfillmentConfig.type` rate les tenants multi-modes (1 type config, 2 modes actifs). Clé sur `fulfillmentActiveModes` ou diversité `executionFulfillmentType` par page plutôt que le nombre de rows config.
- [ ] **[PROJECT]** Pas de resync statut Shipper.network (in-transit / delivered) — `ShipperApiClient` : `createOrder` seulement, pas `getOrder` / webhook. Plafond FC = « Expédié ». Intégration partenaire à construire.

### UX harmonization — All Orders vs Confirmation (post-deploy, pas des bugs)

Écart de **perception** entre `/sales` et `/cod-confirmations` : les deux sont paginés par **curseur** (confirmé, pas une régression — défaut All Orders **20** depuis `b14a8b2`). Divergence cosmétique, pas de problème de données. Alignement **optionnel** si les agents/utilisateurs trouvent ça confus — **basse priorité**.

- [ ] **Défaut page size** : All Orders `20` → `25` pour matcher COD (`getStoredShopifyOrdersPageSize` / `shopify-orders-page-prefs.ts`) — trivial.
- [ ] **Footer total** : All Orders n’affiche que `Affichage 1–20` ; COD affiche `sur X commandes`. Ajouter « sur X » sur All Orders = `COUNT(*)` ou estimation dans `listOrders` — **volontairement omis** pour perf curseur (tradeoff, pas gratuit).
- [ ] **Recherche** : All Orders = filtre **client-side page courante** ; COD = **server-side** (`debouncedSearch` → API). Passer All Orders en server-side = travail réel (`listOrders` + UI).

### Priorité haute

- [x] **Purchases** — pagination API cursor + `useInfiniteQuery` (`7592593` · `50fad3c` · backend `work-purchases`).
- [ ] **COD table** — virtualisation ou fenêtre de lignes si pages >50 commandes (post-split architecture).
- [ ] **Dashboard KPI** — lazy `recharts` ou remplacement SVG sparklines sur route KPI.
- [ ] **pptx-preview** — thumbnail serveur ou worker (chunk ~1,2 MB).

### Priorité moyenne

- [ ] **DeliveryPage / HrPage / ShopifyOrders** — extraction + virtualisation tables longues.
- [ ] **`manualChunks`** — `vendor-react`, `vendor-query`, `vendor-radix` pour cache long terme.
- [ ] **Polices idea-dump** — réduire 28 familles @fontsource (~977 KB).
- [ ] **SettingsIntegrationsTab** — polling uniquement onglet actif (#6).
- [ ] **TipTap** — lazy extensions table/image.

### Priorité basse / mesure

- [ ] Re-baseline bundle post-fixes (`stats.html`, comparer `index-*.js` gzip vs ~210 KB audit initial).
- [ ] **CSS** — `@source` par route ou critical CSS shell (#16).
- [ ] Profilage React COD post-split (re-renders `CodTableRow`, confirm flow).

### Liens styling (perf indirecte)

- Split COD réduit parse/maintenance — voir [FRONTEND_STYLE_AUDIT.md](FRONTEND_STYLE_AUDIT.md) §7.5 et [COD_SPLIT_PLAN.md](COD_SPLIT_PLAN.md).

---

*Audit initial : build production juin 2026. Section « État d’avancement » et §8 mises à jour après commits perf `161fde3`…`728f1fa`, pagination Purchases `7592593` · `50fad3c`, et split COD `bf037bc`…`225422f`.*
