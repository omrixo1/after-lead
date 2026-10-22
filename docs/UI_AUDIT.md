# Audit de cohérence UI — design system After Lead

Généré le 2026-10-22, passe de consolidation « design system » (marchand +
admin). Régénération : `python3 /tmp/gen-audit.py` (inventaire par regex —
boutons bruts `<button`, classes hex arbitraires `-[#…]`, tailles de texte
`text-[…px]` hors échelle).

## Référence (une seule source)

- **Bouton universel** : `@afterlead/ui` (`Button`, `IconButton`) — variantes
  `primary | secondary | ghost | subtle | destructive | link`, tailles
  `sm 32 / md 36 (défaut) / lg 44 / xl 56`, `icon / icon-sm / icon-lg`.
  États : hover, pressé 0,97, anneau de focus, `loading` (spinner, libellé
  conservé, largeur verrouillée), `disabledReason` (infobulle de motif).
  Alias legacy `default → primary`, `outline → secondary`, `xs → sm`.
- **Composants universels** : `PageHeader`, `AnimatedTabs` (onglets,
  soulignement animé) / `SegmentedControl` (pill), `DataTable`
  (+ `RowActions`, `BulkBar`), `Dialog` / `ConfirmDialog`, `Menu`, `Switch`,
  `Checkbox` (coche dessinée), `Input`, `Skeleton`, `AnimatedToast`,
  `KpiCard` (interpolation `TweenNumber`), `Avatar` / `AvatarGroup`
  (présence), `StatusBadge` + carte de tons `ORDER_STATUS_TONE`,
  `EmptyState`. Drawer = `Sheet` des apps sur le même socle.
- **Échelles** : espacements 4/8/12/16/24/32, typographie 12/13/14/16/20/24,
  icônes Lucide (trait 1,75), mouvement du système `motion` (120/180/260 ms).
- **Gardes ESLint** (`no-restricted-syntax`) : `<button>` brut interdit hors
  `packages/ui` — `error` sur le code neuf, `warn` sur la dette listée
  (cliquets `I18N_LEGACY_FILES`, `COMPONENT_GUARD_LEGACY_FILES`,
  `GUARD_LEGACY_FILES`). Même garde pour les hex arbitraires et, dans les
  pages marchand, les chaînes JSX en dur (i18n). Retirer un fichier des
  listes dès sa migration — ne jamais en ajouter.
- **Galerie de référence** : route interne `/app/_ui` (dev ou OWNER) —
  chaque composant, variantes et états, clair/sombre via le shell.

## Corrigé pendant cette passe

| Aire | Commit | Contenu |
|---|---|---|
| Socle `packages/ui` | `e85110a` | Button universel complet, Checkbox, PageHeader, EmptyState, Avatar/AvatarGroup, KpiCard, ConfirmDialog, StatusBadge + `ORDER_STATUS_TONE`, test happy-dom du Button. |
| Lint + Réglages marchand | `6c2f10d` | Règle anti-`<button>` (error hors cliquet) ; migration des 10 surfaces Réglages (dont `SettingsDirtyBar` en Button, Segmented local → SegmentedControl). |
| Marchand vivant + galerie | `9887af5` | Compteurs d’onglets pulsants, aperçu commande au survol (400 ms), Supervision (PageHeader/KpiCard/Avatar présence/StatusBadge), `DataTableRow` souris, galerie `/app/_ui`. |
| Admin | `9a4f737` | Copie locale du Button supprimée (ré-export du package), 20 derniers boutons bruts migrés, PageHeader/KpiCard/StatusBadge, ESLint error hors dette. |

## Inventaire par page

### Marchand — frontend/src/pages

| Page | Boutons bruts | Hex arbitraires | Texte hors échelle | Statut |
|---|---:|---:|---:|---|
| `LoginPage.tsx` | 6 | 12 | 0 | Dette listée |
| `UseAdminPortalPage.tsx` | 0 | 0 | 0 | Conforme |
| `WelcomePage.tsx` | 0 | 0 | 0 | Conforme |
| `_ui/UiGalleryPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `apps/AppsDetailPage.tsx` | 0 | 0 | 0 | Conforme |
| `apps/CarrierStageMappingSection.tsx` | 2 | 3 | 5 | Dette listée |
| `apps/FulfillmentAppPage.tsx` | 4 | 9 | 3 | Dette listée |
| `apps/ShopifyMerchantFlow.tsx` | 0 | 0 | 0 | Conforme |
| `apps/WooCommerceMerchantFlow.tsx` | 0 | 0 | 0 | Conforme |
| `auth/GoogleCallbackPage.tsx` | 0 | 1 | 0 | Dette listée |
| `auth/NoWorkspacePage.tsx` | 0 | 1 | 0 | Dette listée |
| `auth/VerifyEmailPage.tsx` | 0 | 0 | 1 | Dette listée |
| `courier/CourierManifestPage.tsx` | 3 | 0 | 3 | Dette listée |
| `invite/AcceptTeamInvitePage.tsx` | 0 | 0 | 0 | Conforme |
| `orders/ChangeWarehouseDialog.tsx` | 2 | 0 | 0 | Dette listée |
| `orders/ConfirmationPage.tsx` | 0 | 0 | 0 | Conforme |
| `orders/ConfirmationQueuePage.tsx` | 33 | 17 | 6 | Dette listée |
| `orders/ConfirmationSupervisorPage.tsx` | 0 | 1 | 0 | Corrigée (passe DS) |
| `orders/ManifestsPage.tsx` | 10 | 0 | 1 | Dette listée |
| `orders/OrderDrawer.tsx` | 3 | 0 | 0 | Dette listée |
| `orders/OrderStatusPill.tsx` | 1 | 0 | 0 | Dette listée |
| `orders/OrdersListView.tsx` | 0 | 0 | 0 | Conforme |
| `orders/OrdersPage.tsx` | 0 | 0 | 0 | Conforme |
| `orders/OrdersRichPage.tsx` | 31 | 14 | 1 | Corrigée (passe DS) |
| `orders/ReturnsPage.tsx` | 1 | 0 | 0 | Dette listée |
| `orders/confirmation-priority-criteria.tsx` | 2 | 2 | 0 | Dette listée |
| `orders/order-actions.ts` | 0 | 0 | 0 | Conforme |
| `orders/order-drawer-actions.ts` | 0 | 0 | 0 | Conforme |
| `orders/prepare-dialog-logic.ts` | 0 | 0 | 0 | Conforme |
| `products/AvailableInlineEdit.tsx` | 3 | 1 | 2 | Dette listée |
| `products/InventoryPage.tsx` | 14 | 9 | 3 | Dette listée |
| `products/MovementsPage.tsx` | 3 | 5 | 1 | Dette listée |
| `products/ProductDetailPage.tsx` | 2 | 3 | 5 | Dette listée |
| `products/ProductsPage.tsx` | 20 | 10 | 2 | Dette listée |
| `products/StockActionsDialogs.tsx` | 11 | 4 | 0 | Dette listée |
| `products/UnmappedProductsPage.tsx` | 4 | 2 | 0 | Dette listée |
| `products/WarehouseStockChevron.tsx` | 1 | 0 | 1 | Dette listée |
| `products/products-ui.ts` | 0 | 2 | 0 | Dette listée |
| `scan/ScanRedirectPage.tsx` | 0 | 0 | 0 | Conforme |
| `settings/ChannelsGroupLayout.tsx` | 0 | 0 | 1 | Dette listée |
| `settings/SettingsAppearancePage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `settings/SettingsBoutiquesPage.tsx` | 5 | 0 | 8 | Dette listée |
| `settings/SettingsCarrierStagesPage.tsx` | 0 | 0 | 0 | Conforme |
| `settings/SettingsChannelConnectionPage.tsx` | 0 | 2 | 17 | Dette listée |
| `settings/SettingsCompanyPage.tsx` | 2 | 0 | 0 | Dette listée |
| `settings/SettingsConfirmationPage.tsx` | 3 | 7 | 6 | Dette listée |
| `settings/SettingsInventoryPage.tsx` | 10 | 1 | 4 | Dette listée |
| `settings/SettingsNotificationsPage.tsx` | 0 | 0 | 0 | Conforme |
| `settings/SettingsOrderCreationPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `settings/SettingsPage.tsx` | 0 | 0 | 0 | Conforme |
| `settings/SettingsPresencePage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `settings/SettingsProfilePage.tsx` | 10 | 0 | 1 | Dette listée |
| `settings/SettingsSalesChannelsPage.tsx` | 8 | 1 | 18 | Dette listée |
| `settings/SettingsSecurityPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `settings/SettingsShippingPage.tsx` | 1 | 0 | 1 | Dette listée |
| `settings/SettingsStockRulesPage.tsx` | 0 | 0 | 5 | Corrigée (passe DS) |
| `settings/SettingsTeamsPage.tsx` | 0 | 0 | 1 | Corrigée (passe DS) |
| `settings/SettingsUsersPage.tsx` | 0 | 0 | 1 | Corrigée (passe DS) |
| `settings/ShippingCarriersTab.tsx` | 0 | 0 | 1 | Corrigée (passe DS) |
| `settings/WorkflowGroupLayout.tsx` | 0 | 0 | 0 | Conforme |
| `settings/WorkflowPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `settings/settings-page-skeleton.tsx` | 0 | 0 | 0 | Conforme |
| `settings/settings-ui.tsx` | 0 | 1 | 1 | Corrigée (passe DS) |
| **Total** | **195** | **108** | **99** | |

### Admin — client-dashboard/src/pages

| Page | Boutons bruts | Hex arbitraires | Texte hors échelle | Statut |
|---|---:|---:|---:|---|
| `AdminShell.tsx` | 0 | 1 | 0 | Corrigée (passe DS) |
| `DashboardPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `LoginPage.tsx` | 0 | 12 | 0 | Corrigée (passe DS) |
| `MerchantsPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `MonitoringPage.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `WelcomePage.tsx` | 0 | 0 | 0 | Conforme |
| `apps/AppsCatalogPage.tsx` | 0 | 3 | 1 | Corrigée (passe DS) |
| `apps/AppsDetailPage.tsx` | 0 | 2 | 0 | Dette listée |
| `apps/ShopifyConnectPanel.tsx` | 0 | 0 | 0 | Corrigée (passe DS) |
| `auth/GoogleCallbackPage.tsx` | 0 | 1 | 0 | Dette listée |
| `auth/NoWorkspacePage.tsx` | 0 | 1 | 0 | Dette listée |
| `invite/AcceptInvitePage.tsx` | 0 | 0 | 0 | Conforme |
| `platform/ConnectionRequestsPage.tsx` | 0 | 0 | 0 | Conforme |
| `platform/PlatformAdminsPage.tsx` | 0 | 0 | 0 | Conforme |
| `platform/PlatformAppDetailPage.tsx` | 0 | 0 | 0 | Conforme |
| `platform/PlatformAppsPage.tsx` | 0 | 0 | 0 | Conforme |
| `platform/PlatformAuditPage.tsx` | 0 | 0 | 0 | Conforme |
| `platform/PlatformCompanyPage.tsx` | 0 | 28 | 0 | Corrigée (passe DS) |
| **Total** | **0** | **48** | **1** | |


## Dette restante (à migrer page par page, puis retirer des cliquets)

- **File de confirmation** (`ConfirmationQueuePage.tsx`, 33 boutons bruts) :
  surface la plus dense ; les actions principales passent déjà par le
  système de mouvement. Migration à coupler avec la prochaine évolution
  fonctionnelle de la file.
- **Commandes** (`OrdersRichPage.tsx`, 31 boutons bruts résiduels) : en-tête,
  compteurs et aperçu sont migrés ; restent les cellules et dialogues
  secondaires (warn via `I18N_LEGACY_FILES`).
- **Hex arbitraires** : 108 occurrences marchand (pages) + 48 admin,
  essentiellement les anciennes pages Shopify/Apps et le shell sombre.
  Les jetons `erp-*` / neutres doivent les remplacer au fil des migrations.
- **Texte hors échelle** : valeurs 10/11/15 px tolérées dans les tableaux
  denses (badges, méta) — à trancher lors de la migration de chaque page.
- **Doublons locaux** : `avatar.tsx` et `badge.tsx` existent encore dans
  chaque app ; les nouveaux écrans utilisent `Avatar` / `StatusBadge`
  du package. La file et les commandes conservent leurs pastilles métier
  (`OrderStatusPill`) alignées sur la même carte de tons.
- **Vérification visuelle** : pas de pixel-diff automatisé (pas de
  Playwright dans le repo) — la régression repose sur les tests DOM
  (Button), le typecheck strict et les captures avant/après de la passe.

## Règles à appliquer pour tout nouveau code

1. Aucun `<button>` brut : `Button` / `IconButton` uniquement (lint error).
2. Un seul `primary` par zone ; primaire à droite dans en-têtes et pieds
   de dialogue ; `destructive` en dernier, avec `ConfirmDialog`.
3. Libellés verbes (« Enregistrer », « Envoyer en préparation ») via i18n.
4. Statuts : jamais d’énumération brute affichée — `StatusBadge` +
   `ORDER_STATUS_TONE`, libellé traduit.
5. Espacements et tailles dans les échelles ci-dessus ; icônes Lucide.
