# Audit CSS / styling — Frontend React (`merchant-app/`)

**Date audit initial :** 18 mai 2026  
**Dernière mise à jour :** 11 juin 2026  
**Périmètre :** `merchant-app/src` (~255+ fichiers `.tsx`, Vite + React 19)  
**Méthode :** analyse statique initiale (`rg`, lecture de fichiers clés) + suivi d’implémentation par phases.

---

## État d’avancement (résumé)

| Phase | Statut | Commits principaux |
|-------|--------|-------------------|
| **0** Garde-fous (tokens + ESLint + CONTRIBUTING) | **DONE** | `b14a8b2` · tokens `@theme` étendus `a674349` |
| **1** shadcn `dialog` / `select` / `label` + pilotes | **DONE** | `b14a8b2` (primitives + `warehouse-form-dialog`, `drive-folder-dialog`, `CompanySettingsBlock`, `HrRemunerationSettingsBlock`) |
| **2** Tokens gris toolbar (pilotes) | **DONE** | `a674349` (aliases surface) · `3ae91c6` (`toolbar-dropdown-ui`) · pages pilotes PackPick/Returns tokenisées en amont de la phase 3 |
| **3** `ErpPageToolbar` | **DONE** (pilotes + wave) | `a674349`…`b4c3c02` (voir §7.3) |
| **4** Boutons & formulaires | **BACKLOG** | variante `toolbar` CVA ajoutée (`a674349`) ; reste `academyPrimary*` / `ErpFormField` |
| **5** COD & mega-pages (styles) | **PARTIAL** | split structurel COD **DONE** (`bf037bc`…`225422f`) — hex table/dialog hors toolbar **BACKLOG** |
| **6** Analytics & badges | **BACKLOG** | — |
| **7** Inline CSS / CSS scopés | **BACKLOG** | — |

**ESLint `no-restricted-syntax` (hex arbitraires) :** ~1 198 (audit initial) → **~1 088** (juin 2026, après phases 2–3).

**Décision design (phase 3) :** toolbar sombre `#1F2937` = standard pages données via tokens `erp-strong` / `erp-surface-toolbar` ; orange/`primary` = CTAs uniquement.

**HrPage / DeliveryPage :** **pas de migration `ErpPageToolbar`** — layout incompatible (onglets RH ; boutique header + barres bulk par section livraison). **Token-migration-only** au prochain passage (gris toolbar → classes `erp-*`), hors scope phase 3.

---

## Résumé exécutif

| Indicateur | Valeur |
|------------|--------|
| Fichiers `.tsx` | 255 |
| Usages `className=` | ~6 247 |
| Usages `style={` (tous) | ~109 |
| Usages `style={{` (objet inline) | ~86 |
| Fichiers important `academy-ui` | 73 |
| Fichiers avec `Button` shadcn | 97 |
| `<Button>` rendus | ~441 |
| `<button>` natifs | ~187 |
| `<Input>` shadcn | ~139 |
| `<input>` natifs | ~60 |
| `<select>` natifs | ~42 |
| Composants `ui/` shadcn | 17 |

**Conclusion :** le problème principal n’est **pas** le volume d’inline CSS (~109 occurrences, souvent légitimes : positionnement calendrier, charts, drag-and-drop). Le vrai risque est la **duplication de couleurs et de motifs Tailwind en dur** — notamment la palette grise « toolbar ERP » (`#1F2937`, `#6B7280`, `#E5E7EB`) répétée des centaines de fois en classes arbitraires `text-[#…]`, `bg-[#…]`, `border-[#…]`, en parallèle d’un système de tokens CSS déjà présent dans `index.css` et `academy-ui.ts`.

---

## 1. Approches de styling utilisées

### 1.1 Tailwind CSS v4 (approche dominante)

- **Config :** `src/index.css` — `@import 'tailwindcss'`, `@theme inline`, variables shadcn.
- **Usage :** quasi tous les composants via `className` + utilitaire `cn()` (`@/lib/utils`, ~879 appels).
- **Part :** >95 % du styling applicatif.

### 1.2 shadcn/ui + Radix UI

- **Dossier :** `src/components/ui/` (17 fichiers).
- **Composants présents :** `button`, `input`, `card`, `badge`, `table`, `tabs`, `sheet`, `dropdown-menu`, `popover`, `tooltip`, `avatar`, `scroll-area`, `separator`, `collapsible`, `context-menu`, `Skeleton`, `store-connection-callout`.
- **CVA :** `class-variance-authority` utilisé surtout dans `button.tsx` et `badge.tsx` (3 fichiers avec `cva(` au total).
- **Manques notables :** pas de `dialog.tsx`, `select.tsx`, `label.tsx`, `checkbox.tsx`, `switch.tsx` dans `ui/` — les pages importent souvent `Dialog` directement depuis `radix-ui`.

### 1.3 Fichiers CSS globaux et scopés

| Fichier | Rôle |
|---------|------|
| `src/index.css` | Tokens, thème clair/sombre, animations After Lead, densité compacte, styles Lucide duotone, skeleton shimmer |
| `src/components/ask-ai/ask-ai.css` | Layout chat Ask AI |
| `src/components/idea-dump/idea-dump-rich-editor.css` | TipTap / éditeur riche |
| `src/components/idea-dump/idea-dump-motion.css` | Transitions Drive / Idea dump |
| `src/components/drive/drive-pptx-preview.css` | Prévisualisation PPTX |
| `src/components/drive/drive-pptx-card-thumbnail.css` | Miniatures cartes |
| `src/styles/idea-dump-export.css` | Export document |
| `src/styles/idea-dump-editor-fonts.css` | 20+ polices @fontsource (éditeur uniquement) |

**Total :** 8 fichiers CSS. Usage ciblé (éditeur, drive, ask-ai), pas la majorité de l’app.

### 1.4 Constantes de classes TypeScript (« utility strings »)

| Module | Rôle |
|--------|------|
| `src/lib/academy-ui.ts` | Charte After Lead : shell, cartes, boutons primaires, badges succès, inputs recherche (~140 lignes de classes Tailwind concaténées) |
| `src/lib/toolbar-dropdown-ui.ts` | Menus déroulants toolbar (Confirmation, Commandes, etc.) |
| `src/lib/workspace-hub-tabs.ts` | Onglets hub workspace |
| `src/components/analytics/analytics-dashboard-ui.tsx` | Cartes analytics, titres de section |
| `src/components/analytics/analytics-dashboard-shared.ts` | Palette pastel analytics |

Ces modules **centralisent** une partie du design, mais beaucoup de pages **ne les utilisent pas** et recopient les mêmes hex en local.

### 1.5 Styles inline (`style={{ … }}`)

- **~86** objets inline dans `.tsx`.
- **Cas légitimes :** positionnement calendrier (`week-calendar-grid.tsx`), largeur % charts (Recharts), drag transforms (dnd-kit), couleurs dynamiques picker, lecteur média.
- **Pas le goulet principal** par rapport aux ~1 600+ classes Tailwind arbitraires avec hex.

### 1.6 Non utilisés

| Approche | Statut |
|----------|--------|
| CSS Modules (`.module.css`) | **0 fichier** |
| styled-components / Emotion | **0** |
| Sass/Less | **0** |
| MUI / Chakra / Ant Design | **0** |

### 1.7 Polices

- **App shell :** Nunito Variable (`index.css`).
- **Idea dump éditeur :** 20 familles @fontsource (latin + arabe) — scope isolé, acceptable.
- **Pas de fuite** de font-family inline dans les pages métier (sauf toolbar éditeur).

---

## 2. Analyse de duplication

### 2.1 Palette grise « toolbar ERP » (duplication majeure)

Couleurs copiées en dur dans des classes Tailwind arbitraires au lieu d’utiliser `foreground`, `muted-foreground`, `border` :

| Couleur | Occurrences (fichiers `.tsx`/`.ts`/`.css`) | Rôle typique |
|---------|---------------------------------------------|--------------|
| `#1F2937` | **366** | Texte principal toolbar / tableaux |
| `#6B7280` | **230** | Texte secondaire, placeholders |
| `#E5E7EB` | **268** | Bordures, fonds segmentés |
| `text-[#…]` (toutes) | **739** | Texte arbitraire |
| `bg-[#…]` | **341** | Fonds arbitraires |
| `border-[#…]` | **533** | Bordures arbitraires |

**Fichiers les plus touchés (exemples) :**

- `pages/CodConfirmationsPage.tsx` — 56 refs `#1F2937` / toolbar
- `pages/ShopifyOrdersPage.tsx` — 54 refs
- `pages/InventoryPage.tsx` — 48 refs
- `pages/HistoryPage.tsx` — 45 refs
- `pages/PurchasesPage.tsx` — 44 refs
- `pages/HrPage.tsx` — 37 refs
- `pages/DeliveryPage.tsx` — 32 refs
- `pages/PackPickPage.tsx` — 36 refs

Ces pages partagent la même structure visuelle (toolbar sombre, filtres, table dense) mais **recollent les classes** au lieu d’un composant `ErpDataPageToolbar` ou des tokens `--erp-toolbar-*`.

### 2.2 Boutons primaires (≥3 implémentations)

1. **`Button variant="default"`** — shadcn, basé sur `--primary` (orange marque).
2. **`academyPrimarySolidButtonClass` / `academyPrimaryToolbarButtonClass`** — `academy-ui.ts`, ~30 fichiers ; duplique le CTA orange avec overrides `text-white`, `dark:bg-primary`.
3. **Boutons toolbar custom** — ex. `bg-[#1F2937] text-white rounded-lg` directement dans les pages COD / Commandes.

Exemple de divergence :

```ts
// academy-ui.ts — CTA « officiel »
export const academyPrimarySolidButtonClass =
  'rounded-lg bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange-light)] …'

// pages/* — toolbar action (pattern répété)
className="… bg-[#1F2937] hover:bg-[#1F2937]/90 text-white …"
```

### 2.3 Champs de recherche / filtres

- **Centralisé :** `academySearchInput` dans `academy-ui.ts`.
- **Dupliqué :** nombreuses pages redéfinissent `h-9 rounded-lg border border-[#E5E7EB] …` ou utilisent `Input` shadcn sans variante dédiée.
- **`toolbarDropdownTriggerClass`** — existe dans `toolbar-dropdown-ui.ts` mais seulement **~4 fichiers** l’importent ; les autres pages COD/Inventory/History recopient un trigger quasi identique.

### 2.4 Cartes et surfaces

| Pattern | Où c’est défini | Problème |
|---------|-----------------|----------|
| `academyCard` | `academy-ui.ts` | Bien centralisé, utilisé analytics |
| `Card` shadcn | `ui/card.tsx` | Utilisé ailleurs avec classes additionnelles différentes |
| `rounded-xl border border-[#E5E7EB] bg-white shadow-sm` | Dispersé dans settings, integrations, HR | 3e variante de « carte » |

### 2.5 Barres segmentées (tabs locaux)

- **Partagé :** `ErpSegmentedViewBar` (`components/shared/erp-segmented-view-bar.tsx`) — encore avec `#1F2937` / `#E5E7EB` en dur.
- **Dupliqué :** `TestimonialsSettingsFields`, `NewsletterSettingsFields`, `HeaderSettingsFields`, `ui-preference-field.tsx`, analytics — chacun a son `Segmented` local avec `bg-muted p-1 rounded-lg`.

### 2.6 Badges « succès »

`academy-ui.ts` exporte **12 variantes** de badges/surfaces vertes (`academySuccessBadge`, `academySuccessBgSoft`, `academySuccessBorderStrong`, …) — bonne intention, mais difficile à maintenir ; chevauche `Badge` shadcn (`ui/badge.tsx`) non aligné sur les mêmes tokens.

### 2.7 Dialogues / modales

| Pattern | Fichiers concernés |
|---------|-------------------|
| `Sheet` shadcn | `ui/sheet.tsx`, formulaires latéraux |
| `Dialog as DialogPrimitive` depuis `radix-ui` | CodConfirmationsPage, ShopifyOrdersPage, ~15 dialogs métier |
| `SimpleModal` custom | `dashboard/components/SimpleModal.tsx` |
| Login legal modal | composant auth dédié |

Pas de `Dialog` shadcn unifié → padding, overlay, animation et focus trap **légèrement différents** selon l’écran.

---

## 3. Inventaire des styles inline (pire en premier)

Classement par `style={` dans les `.tsx` :

| Rang | Fichier | Count | Nature |
|------|---------|-------|--------|
| 1 | `components/calendar/week-calendar-grid.tsx` | 10 | Positionnement créneaux horaires |
| 2 | `components/idea-dump/idea-dump-note-list-row.tsx` | 7 | Layout liste notes |
| 2 | `components/idea-dump/idea-dump-note-card.tsx` | 7 | Cartes notes |
| 4 | `components/workspace/workspace-hub-folder-list-row.tsx` | 6 | Lignes dossiers |
| 5 | `components/ui/Skeleton.tsx` | 5 | Largeurs shimmer dynamiques |
| 5 | `components/idea-dump/idea-dump-folder-card.tsx` | 5 | Grille cartes |
| 5 | `components/drive/drive-folder-card.tsx` | 5 | Idem drive |
| 8 | `components/dashboard/confirmation-kpis-dashboard.tsx` | 4 | Charts KPI |
| 9 | `pages/idea-dump/IdeaDumpHomePage.tsx` | 3 | Layout grille |
| 9 | `pages/idea-dump/IdeaDumpFolderPage.tsx` | 3 | Layout dossier |
| 9 | `components/idea-dump/idea-dump-rich-editor.tsx` | 3 | Éditeur |
| 9 | `components/drive/drive-file-sortable-list.tsx` | 3 | DnD |

**Pages métier « data » (COD, Inventory, Shopify) :** seulement **1–2** inline chacune — confirme que la dette est surtout **Tailwind arbitraire**, pas inline.

---

## 4. Audit couleurs & typographie

### 4.1 Tokens CSS existants (`index.css` :root)

Bien structurés :

- **Marque :** `--brand-orange`, `--brand-black`, `--brand-navy`, `--brand-green`, `--brand-red`, `--brand-canvas`, etc.
- **shadcn :** `--background`, `--foreground`, `--primary`, `--muted`, `--border`, `--card`, …
- **Layout :** `--topbar-height`, `--erp-sidebar-expanded-width`, `--erp-font-scale`

**Problème :** les tokens existent mais **~40 % des écrans data** ignorent `text-foreground` / `text-muted-foreground` au profit de `#1F2937` / `#6B7280`.

### 4.2 Couleurs hex hardcodées (échantillon)

| Famille | Exemples | Variantes distinctes (est.) |
|---------|----------|-------------------------------|
| Gris toolbar | `#1F2937`, `#6B7280`, `#E5E7EB`, `#F3F4F6`, `#FAFAFA`, `#868C98`, `#525866`, `#64748B` | **8+** |
| Bordures | `#E2E8F0`, `#E8EAED` | 2 (proches de `--border`) |
| Succès | `#1f7a4f`, `#3EBF7A` (token) | 2 |
| Meta / intégrations | `#0081FB` | 1 |
| Calendar Google-like | `#1A73E8` | 1 |
| Analytics pastels | `#A7F3D0`, `#C4B5FD`, `#BAE6FD` | 3+ (gradients) |
| Marque (OK) | `#fc5a31`, `#0d0d0d` | alignés sur tokens |

**Total hex uniques dans `src/` :** ~50–60 valeurs distinctes (hors exports PDF/idea-dump).

### 4.3 Typographie Tailwind

| Classe | Usage approximatif | Commentaire |
|--------|-------------------|-------------|
| `text-sm` | Très fréquent | Standard ERP |
| `text-xs` | Très fréquent | Tableaux, badges |
| `text-[11px]` | ~34+ (COD page seule) | **Taille custom non tokenisée** |
| `text-[10px]` | Nav badges, chips | Idem |
| `text-[#6B7280]` | 35+ (HrPage) | **Couleur+taille dupliquées** |
| `text-2xl` / `text-3xl` | Titres pages | OK |
| `font-semibold` / `font-medium` | Partout | 2 graisses dominantes |

**Échelle typographique :** pas de fichier `typography.ts` ; `html { font-size: calc(16px * var(--erp-font-scale)) }` compresse globalement à 0.9 — bon mécanisme, mais les `text-[11px]` **contournent** l’échelle.

### 4.4 Variantes de boutons (estimation)

| Style visuel | Mécanisme | Count usages |
|--------------|-----------|--------------|
| Primary orange | `Button` default / `academyPrimary*` | ~150+ |
| Toolbar dark `#1F2937` | classes ad hoc | ~80+ |
| Outline | `Button variant="outline"` | ~202 |
| Ghost | `Button variant="ghost"` | ~133 |
| Destructive | `Button variant="destructive"` | ~30 |
| Icon-only custom | `size-7`, `size-8` dispersés | ~50+ |
| Segmented tab | `ErpSegmentedViewBar` + copies | ~15 implémentations |

**≈ 9 familles visuelles de boutons** pour une app qui n’en devrait avoir que 4–5 (primary, secondary, outline, ghost, destructive).

---

## 5. Incohérences de composants

### 5.1 Boutons

| Écran | Comportement |
|-------|--------------|
| COD / Shopify / Inventory | Toolbar `bg-[#1F2937]`, icônes Lucide 16px, hauteur ~36px |
| Settings / Integrations | `Button` + `academyPrimarySolidButtonClass` |
| Idea dump / Drive | `Button` ghost + menus contextuels custom |
| Analytics | `Button` outline + cartes pastel |

**Symptôme :** même action « Exporter » ou « Filtrer » a un rendu différent selon le module.

### 5.2 Inputs & selects

- `Input` shadcn : hauteur par défaut, utilisé login/settings.
- `academySearchInput` : hauteur 40px, ombre, pas de bordure — pages academy.
- `<select>` natif stylé inline : Purchases, Cod form, academy-shell override CSS — **3 rendus**.

Pas de `Select` shadcn → accessibilité et style **incohérents**.

### 5.3 Formulaires

- `purchase-expense-form-fields.tsx`, `warehouse-form-dialog.tsx`, `CompanySettingsBlock.tsx` : labels `text-xs text-muted-foreground` + `Input`.
- `CodOrderForm` (web-builder) / pages COD : labels `text-sm font-medium` + inputs natifs `rounded-lg border`.
- `ui-preference-field.tsx` : troisième variante pour les réglages.

### 5.4 Tableaux data

- `Table` shadcn utilisé sur COD/Shopify (bon).
- Densité via `.academy-shell [data-slot='table-cell']` dans `index.css` — mais **classe `academy-shell` pas toujours sur le parent** (0 fichier ne l’applique explicitement comme wrapper page d’après grep `academy-shell` dans tsx).
- Certaines pages utilisent des `<table>` HTML + classes manuelles (HrPage, sections settings).

### 5.5 Modales

- Padding contenu : `Sheet` vs `DialogPrimitive` vs `SimpleModal` — 3 échelles de spacing.
- Boutons pied de modale : parfois `Button`, parfois `academyPrimarySolidButtonClass` sur `<button>`.

### 5.6 Skeletons / loading

- `Skeleton` custom (`ui/Skeleton.tsx`) avec variantes `table`, `text`, etc.
- Loaders After Lead (`after-lead-loading.tsx`) — autre langage visuel.
- Skeletons inline dans pages integrations — troisième style.

---

## 6. Architecture cible proposée

### 6.1 Design tokens (couche 1)

Étendre `index.css` avec aliases sémantiques **ERP** (en plus des tokens shadcn existants) :

```css
:root {
  /* Toolbar / data pages — remplace #1F2937, #6B7280, #E5E7EB */
  --erp-text-strong: var(--foreground);
  --erp-text-muted: var(--muted-foreground);
  --erp-border-subtle: var(--border);
  --erp-surface-toolbar: var(--foreground); /* ou token dédié si toolbar sombre conservé */
  --erp-surface-segmented: color-mix(in srgb, var(--muted) 80%, transparent);

  /* Typo data-dense */
  --erp-text-xs: 0.6875rem;   /* 11px */
  --erp-text-caption: 0.75rem; /* 12px */
}
```

Exposer via `@theme inline` pour classes Tailwind : `text-erp-muted`, `bg-erp-toolbar`, etc.

### 6.2 Bibliothèque UI partagée (couche 2)

Compléter `components/ui/` :

| Composant | Priorité | Notes |
|-----------|----------|-------|
| `dialog.tsx` | P0 | Wrapper Radix unifié |
| `select.tsx` | P0 | Remplacer `<select>` natifs |
| `label.tsx` | P1 | Formulaires |
| `checkbox.tsx` / `switch.tsx` | P1 | Settings |
| `textarea.tsx` | P2 | |

Ajouter dossier `components/erp/` (composés métier) :

| Composant | Rôle |
|-----------|------|
| `ErpPageToolbar` | Barre filtres + actions (remplace 20+ toolbars copiées) |
| `ErpToolbarDropdown` | Wrapper autour de `toolbar-dropdown-ui.ts` |
| `ErpSegmentedControl` | Fusionner `ErpSegmentedViewBar` + copies locales |
| `ErpSearchField` | Basé sur `academySearchInput` tokenisé |
| `ErpDataTable` | `Table` + densité + header sticky |
| `ErpFormField` | Label + hint + Input/Select |
| `ErpBadge` | Unifier badge shadcn + `academySuccess*` |

### 6.3 Règles d’usage (couche 3)

1. **Interdit en nouveau code :** `text-[#`, `bg-[#`, `border-[#` sauf chart/export.
2. **Boutons :** toujours `<Button>` ; variante `toolbar` ajoutée au CVA si toolbar sombre conservé.
3. **Couleurs marque :** `bg-primary`, `text-primary`, `var(--brand-*)` uniquement.
4. **Pages data :** doivent utiliser `ErpPageToolbar` + `ErpDataTable`.
5. **Dialogs :** uniquement `@/components/ui/dialog`.

### 6.4 Consolidation `academy-ui.ts`

- Scinder en : `tokens` (réexport CSS), `primitives` (classes shell), `semantic` (success, danger).
- Réduire les 12 variantes success → 3 (`badge`, `surface`, `interactive`).
- Mapper `ACADEMY` constant object → tokens CSS (éviter double source).

---

## 7. Plan de migration (phases, sans régression visuelle)

### Phase 0 — Garde-fous — **DONE** (`b14a8b2`, extensions `a674349`)

- [x] Tokens `--erp-*` dans `index.css` (aliases light + dark).
- [x] ESLint `no-restricted-syntax` warn sur `text-[#` / `bg-[#` / `border-[#` (`merchant-app/eslint.config.js`).
- [x] `merchant-app/CONTRIBUTING.md` — section styling.

**Risque visuel :** aucun (respecté).

### Phase 1 — shadcn manquants — **DONE** (`b14a8b2`)

- [x] `dialog.tsx`, `select.tsx`, `label.tsx`.
- [x] Dialogs : `warehouse-form-dialog.tsx`, `drive-folder-dialog.tsx`.
- [x] Selects : `CompanySettingsBlock.tsx`, `HrRemunerationSettingsBlock.tsx` (et champs purchases liés).

**Backlog phase 1 :** migrer les ~40 `<select>` natifs restants vers `ui/select` (hors pilotes).

### Phase 2 — Tokens toolbar (pilotes) — **DONE**

- [x] Classes Tailwind `text-erp-strong`, `border-erp-subtle`, `bg-erp-surface-segmented*`, etc. (`a674349`).
- [x] `toolbar-dropdown-ui.ts` tokenisé (`3ae91c6`).
- [x] `erp-segmented-view-bar.tsx` tokenisé (`708560d` création ; tokens alignés phase 2).
- [x] Pilotes page entière : `PackPickPage`, `ReturnsPage` (gris → `erp-*`, pré-phase 3).

**Backlog phase 2 :** token-migration **hors toolbar** sur pages non migrées (tables, modales, empty states) — voir §8.

### Phase 3 — `ErpPageToolbar` — **DONE** (pilotes + wave data pages)

**Infrastructure**

| Commit | Livrable |
|--------|----------|
| `a674349` | `Button variant="toolbar"`, `--erp-surface-toolbar`, `--erp-text-on-toolbar` |
| `3ae91c6` | `components/erp/ErpPageToolbar.tsx`, helpers `toolbarFilterPillClass`, export/refresh |
| `a674349`… | `codToolbarShopTriggerClass` → `toolbarDropdownTriggerClass` (`4adc3ea` / `cod-labels.ts`) |

**Pilotes**

| Commit | Page |
|--------|------|
| `f63fa9b` | PackPickPage |
| `30a462c` | ReturnsPage |
| `d6cbc06` | CodToolbar (compose ; `CodConfirmationsPage` inchangée) |

**Wave**

| Commit | Page | Hex grep (fichier) |
|--------|------|------------------|
| `4adc3ea` | HistoryPage | 30 → 14 |
| `50fad3c` | PurchasesPage | 49 → 39 |
| `fa11fa2` | InventoryPage | 91 → 77 (toolbar only ; table/modales inchangées) |
| `b4c3c02` | ShopifyOrdersPage | 26 → 5 |

**Exclus de `ErpPageToolbar` (token-migration-only, §8)**

- **HrPage** — barre onglets Employés / Performance (segmented), pas de bande search/filtres commune.
- **DeliveryPage** — boutique + refresh dans `setPageHeaderEnd` ; barres bulk par file interne/externe.

**Pages data restantes sans `ErpPageToolbar` :** Finance, Products, CRM, Catalog, Analytics tabs, Settings data tabs, etc.

### Phase 4 — Boutons & formulaires (1 semaine, ~40 fichiers) — **BACKLOG**

- [x] Variante `Button variant="toolbar"` (`a674349`).
- [ ] Remplacer `academyPrimarySolidButtonClass` par `Button variant="default"` là où équivalent.
- [ ] Introduire `ErpFormField` ; migrer settings tabs + warehouses + purchases.

**Fichiers touchés :** ~40.  
**Risque :** faible.

### Phase 5 — COD & mega-pages — **PARTIAL (structure DONE, styles toolbar DONE)**

**Split COD (structure, pas styling global) — DONE** `bf037bc`…`225422f` :

- Module `merchant-app/src/pages/cod-confirmations/` (hooks, colonnes, table, dialogs).
- `CodConfirmationsPage.tsx` : **1 353 lignes** (était ~5 635).
- Voir [COD_SPLIT_PLAN.md](COD_SPLIT_PLAN.md) §8 Phase 2 follow-ups.

**Styles :**

- [x] Toolbar via `CodToolbar` + `ErpPageToolbar` (`d6cbc06`).
- [ ] Hex table / dialogs / `codToolbarShopTriggerClass` résiduel hors toolbar.
- [ ] `ShopifyOrdersPage` table hex, `HrPage`, `CrmPage`, modales Inventory.

**Risque :** élevé sur table/dialog — prévoir tests E2E COD + commandes Shopify.

### Phase 6 — Nettoyage & analytics (1 semaine, ~20 fichiers) — **BACKLOG**

- Unifier badges success (`academySuccess*` → `ErpBadge`).
- Analytics : remplacer hex pastels par tokens chart `--chart-1..5`.
- Idea dump / Drive / Ask AI : hors scope sauf inline → classes si simple.

**Fichiers touchés :** ~20.  
**Risque :** faible.

### Phase 7 — Dette inline & CSS isolés (continu, ~15 fichiers) — **BACKLOG**

- Réduire inline légitime via utilitaires (ex. `grid-row` calendrier).
- Garder CSS scopés idea-dump/drive (TipTap, PPTX) — **ne pas migrer** vers Tailwind.

---

## Annexe A — Fichiers `ui/` actuels

```
button.tsx, input.tsx, card.tsx, badge.tsx, table.tsx, tabs.tsx,
sheet.tsx, dropdown-menu.tsx, popover.tsx, tooltip.tsx, avatar.tsx,
scroll-area.tsx, separator.tsx, collapsible.tsx, context-menu.tsx,
dialog.tsx, select.tsx, label.tsx,
Skeleton.tsx, store-connection-callout.tsx
```

**Composant ERP partagé (hors `ui/`) :** `components/erp/ErpPageToolbar.tsx` (+ `lib/toolbar-dropdown-ui.ts`).

## Annexe B — Pages avec le plus de dette couleur (top 10, juin 2026)

| Page | Toolbar `ErpPageToolbar` | Dette hex restante (hors toolbar) |
|------|--------------------------|-----------------------------------|
| `InventoryPage.tsx` | DONE (`fa11fa2`) | **Élevée** — modales stock, table, KPI cards |
| `HrPage.tsx` | **N/A** (token-only) | **Élevée** — onglets, modales employé |
| `DeliveryPage.tsx` | **N/A** (token-only) | **Élevée** — dialogs motif, tables |
| `pages/settings/SettingsFulfillmentTab.tsx` | — | Élevée |
| `pages/CrmPage.tsx` | — | Élevée |
| `pages/integrations/ShopifyIntegrationsPage.tsx` | — | Élevée |
| `CodConfirmationsPage.tsx` | via `CodToolbar` | Modérée (module extrait) |
| `ShopifyOrdersPage.tsx` | DONE (`b4c3c02`) | Modérée — table, checkboxes |
| `PurchasesPage.tsx` | DONE (`50fad3c`) | Modérée — table, header colonnes |
| `HistoryPage.tsx` | DONE (`4adc3ea`) | Faible |

## Annexe C — Prochaine priorité (juin 2026)

1. **Token-migration** HrPage + DeliveryPage (gris toolbar, sans `ErpPageToolbar`).
2. **Phase 4** — unifier boutons (`academyPrimary*` → `Button`), `ErpFormField`.
3. **Phase 5 suite** — hex table/dialog sur Inventory, ShopifyOrders, Purchases.
4. **Phase 6** — badges success, analytics chart tokens.

---

## 8. Backlog détaillé

### Livraison — source de vérité resolver

- [ ] **`order-delivery-status.util.ts`** est la source de vérité unique pour l’affichage livraison (label, code, source) sur **All Orders**, **COD** et **Delivery** ; miroir frontend `merchant-app/src/lib/order-delivery-status.ts` + tests miroir à garder alignés. Matrice `LIVRAISON_INTERNE` documentée en tête du fichier backend.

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
- [ ] **Footer total** : All Orders n’affiche que `Affichage 1–20` ; COD affiche `sur X commandes`. Ajouter « sur X » sur All Orders = `COUNT(*)` ou estimation dans `listOrders` — **volontairement omis** pour perf curseur (tradeoff, pas gratuit). Voir commentaire `ShopifyOrdersPage` L363.
- [ ] **Recherche** : All Orders = filtre **client-side page courante** ; COD = **server-side** (`debouncedSearch` → API). Passer All Orders en server-side = travail réel (`listOrders` + UI).

### Styling — court terme

- [ ] HrPage : remplacer hex barre onglets + surfaces (`border-erp-subtle`, `text-erp-strong`) — **pas** `ErpPageToolbar`.
- [ ] DeliveryPage : tokeniser barres bulk + highlight order banner — **pas** `ErpPageToolbar`.
- [ ] `ErpPageToolbar` : Finance, Products, CRM, Catalog (si bande filtres standard).
- [ ] Header `setPageHeaderEnd` : colonnes Purchases, shop pickers (hex résiduels).
- [ ] Migrer `DialogPrimitive` restants → `ui/dialog` (COD settings déjà extraits).

### Styling — moyen terme

- [ ] Phase 4 boutons / formulaires (`ErpFormField`, `<select>` → `ui/select`).
- [ ] Phase 5 hex table + modales (Inventory, Hr, Delivery, CRM).
- [ ] Phase 6 analytics + `academySuccess*` consolidation.
- [ ] CI : tendance ESLint hex (objectif −50 % vs baseline).

### COD split — follow-ups (voir COD_SPLIT_PLAN.md §8)

- [ ] Context/provider optionnel (Phase 2 architecture).
- [ ] `submitDisqualify` → snapshot (red flag 5.2).
- [ ] `CodTableRow` comparateur / wrapper identity audit.

---

*Audit initial : analyse statique mai 2026. Sections « État d’avancement » et §7–8 mises à jour juin 2026 après implémentation phases 0–3 et split COD.*
