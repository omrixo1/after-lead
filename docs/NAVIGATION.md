# Navigation After Lead — architecture figée

> **Règle d’or** : toute nouvelle page ou tout nouveau réglage doit entrer
> dans cette structure. Si un besoin ne rentre nulle part, on amende ce
> document d’abord (décision explicite), on ne crée pas un nouvel endroit.

Config canonique marchande : `merchant-app/src/lib/merchant-nav.ts`.
Tests : unicité des ids / routes / libellés + chaque route nav existe +
chaque page app est en nav ou whitelist deep-link.

## Barre latérale principale (espace marchand)

Ordre figé :

**Accueil** → **Commandes** → **Entrepôt** → **Expédition** → **Produits** →
**Finance** → **Analytique** → **Point de vente** → **Réglages**.

### Accueil
| Page | Route |
|------|-------|
| Accueil | `/app` |

### Commandes (module `orders`)
| Page | Route | Permission |
|------|-------|------------|
| Liste des commandes | `/app/orders` | `orders.view` |
| Confirmation | `/app/orders/confirmation` | `confirmation.view` |
| Supervision | `/app/orders/supervision` | `supervision.view` + OWNER/TENANT_ADMIN |

« Mes points » : chip dans l’en-tête Confirmation → `/app/orders/mes-points` (pas d’entrée sidebar).

### Expédition (module `orders`)
| Page | Route | Permission / flag |
|------|-------|-------------------|
| Manifestes | `/app/orders/manifests` | `manifests.view` |
| Retours | `/app/orders/returns` | `returns.view` |

Lots (`/app/orders/lots`) remain reachable as a deep link when `lotsEnabled`, but are **hidden from the main sidebar** (replaced by Manifests).

### Entrepôt (si `wmsEnabled` ou rôle PREPARATEUR — shell entier pour PREPARATEUR)

Section principale **Entrepôt** (`WAREHOUSE_NAV`). Avec plusieurs entrepôts, un
sélecteur en haut de section mémorise le dernier choisi (`erp_wms_last_warehouse_id`).

| Page | Route | Permission |
|------|-------|------------|
| Structure (défaut) | `/app/wms/structure` | `wms.view` (édition : managers + `wms.layout`) |
| Emplacements | `/app/wms/locations` | `inventory.view` ou `wms.view` |

Plan graphique (Carte `/app/wms/map`, Plan `/app/wms/layout`, `…/warehouses/:id/layout`) :
uniquement si `VITE_WMS_VISUAL_DESIGNER=true` ; sinon ces URL redirigent vers `/app/wms/structure`
et ne sont pas dans le menu.

| Page (flag designer) | Route | Permission |
|------|-------|------------|
| Carte (live map) | `/app/wms/map` → `/app/wms/warehouses/:id/layout?mode=live` | `wms.view` |
| Plan (designer, storage-only) | `/app/wms/layout` → `…/layout?mode=design` | `wms.layout` (managers) |
| Rangement | `/app/wms/putaway` | `wms.putaway` |
| Préparation & vagues | `/app/wms/pick` | `wms.pick` |
| Colisage | `/app/wms/pack` | `wms.pack` |
| Comptages & ajustements | `/app/wms/move` | `wms.move` |
| Étiquettes | `/app/wms/labels` | `wms.view` |

**Redirects** : `/app/products/locations` → `/app/wms/locations` lorsque
`wmsEnabled` **et** le designer graphique est actif ; sinon la page reste la liste
des entrepôts (avec un lien vers la Structure si `wmsEnabled`).

**Activer WMS (`wmsEnabled`)** : Réglages → Inventaire & WMS → Entrepôt (WMS) (`/app/settings/inventaire/entrepot`)
→ section **Entrepôt (WMS)** → toggle « Activer les emplacements (WMS) » (ou CTA
**Enable WMS**). Champ DB : `TenantInventorySettings.wmsEnabled`. Indisponible si
`stockSourceMode === CHANNEL` (passer d’abord en stock After Lead).

**Colisage unique** : le scan « En préparation » (Orders) et `/app/wms/pack`
partagent `WmsPackPanel` (bordereau → checklist articles → lot si `lotsEnabled`).

### Produits (module `products`)
| Page | Route | Permission |
|------|-------|------------|
| Catalogue | `/app/products` | `products.view` |
| Catégories | `/app/products/categories` | `products.view` |
| Inventaire | `/app/products/inventory` | `inventory.view` |
| Mouvements | `/app/products/movements` | `inventory.view` |
| Synchronisation du stock | `/app/products/stock-sync` | `inventory.view` |
| Synchronisation catalogue | `/app/products/catalog-sync` | `products.view` |
| Entrepôts | `/app/products/locations` | `inventory.view` (+ **`!wmsEnabled`** seulement si designer graphique actif) |

### Approvisionnement (module `procurement`)
| Page | Route | Permission |
|------|-------|------------|
| Fournisseurs | `/app/products/approvisionnement/fournisseurs` | `procurement.view` |
| Bons de commande | `/app/products/approvisionnement/bons-de-commande` | `procurement.view` |
| Réceptions | `/app/products/approvisionnement/receptions` | `procurement.view` |

Payables restent sous **Finance**.

### Finance · Point de vente
Voir `FINANCE_NAV` dans `merchant-nav.ts` ; POS `/app/pos` (icône Store).

### Analytique (`ANALYTICS_NAV`, icône graphique)
Toutes les pages de statistiques, et elles seules ; aucune dans le « Plus » d’une autre
section. Sous-titres dans la sidebar et le flyout replié (`heading`). Section masquée
si l’utilisateur ne peut ouvrir aucun rapport.

| Groupe | Page | Route | Permission / flag |
|--------|------|-------|-------------------|
| — | Tous les rapports (cartes + chiffre clé) | `/app/analytics` | une des pages ci-dessous |
| Commandes | Statistiques commandes · confirmations | `/app/analytics/{commandes,confirmations}` | `analytics.view` (module `analytics`) |
| Équipe | Statistiques agents · équipes · présence | `/app/analytics/{agents,equipes,presence}` | `analytics.view` (module `analytics`) |
| Équipe | Équipe entrepôt (performance) | `/app/analytics/entrepot` | `wms.team.view` \| `wms.all_warehouses`, `wmsEnabled` |
| Expédition | Statistiques livraison | `/app/analytics/livraison` | `analytics.view` (module `analytics`) |
| Produits | Statistiques produits | `/app/analytics/produits` | `analytics.view` (module `analytics`) |
| Finance | Rapports | `/app/analytics/finance` | `finance.view` (module `finance`) |

Anciennes URL redirigées (query conservée) : `/app/wms/team` → `/app/analytics/entrepot`,
`/app/finance/rapports` → `/app/analytics/finance`.

### Réglages (`/app/settings`)
Sidebar filtrée par permissions (comme la nav principale). Badge « Lecture seule »
si l’utilisateur peut ouvrir sans éditer.

| Groupe | Pages | Gate |
|--------|-------|------|
| Personnel | Mon compte · Apparence · Notifications · Sécurité | toujours |
| Espace de travail | Entreprise · **Modules** · Canaux · Intégrations | `settings.manage` / OWNER·ADMIN |
| Workflow | Étapes · Transporteurs · Création | `orders.settings` |
| Confirmation | Horaires · File · Résultats · Priorisation · Points | `confirmation.settings` (Points : managers) |
| Inventaire & WMS | Source du stock · Règles de stock · Alertes stock · Entrepôt (WMS) · Codes d’emplacement | `inventory.view` \| `products.settings` (Règles de stock : `orders.settings`) |
| Livraison | page unique | `delivery.view` |
| Journal d’activité | page unique | `activity.view` |
| Utilisateurs & équipes | Utilisateurs · Équipes · Présence · Assistant IA | `users.manage` |

Inventaire & WMS : `/app/settings/inventaire/{source,regles-stock,alertes,entrepot,codes-emplacements}`.
Anciennes URL redirigées : `/app/settings/inventaire` → `source`, `/app/settings/workflow/regles-stock` → `inventaire/regles-stock`.

## Console admin (`admin-dashboard`)

- **Tableau de bord** `/`
- **Opérations** : Marchands · Demandes · Signalements
- **Plateforme** : Apps · IA · Monitoring
- **Administration** : Équipe · Journal · Entreprise (`/settings/company`)

## Où vit chaque type de réglage

1. **Connecter un service** → Réglages → Intégrations.
2. **Règle métier** → Réglages du domaine.
3. **Donnée d’exploitation** → Commandes / Expédition / Produits / Entrepôt.
4. **Préférence personnelle** → Personnel.
5. **Identité et accès** → Entreprise / Utilisateurs & équipes.

## Pages en violation (à migrer, pas à étendre)

| # | Endroit | Violation | Cible |
|---|---------|-----------|-------|
| 1 | Réglages → Livraison/:provider | Connexion transporteur hors Intégrations | Intégrations |
| 2 | Composants `pages/apps/*` Shopify/Woo | Hébergés hors settings | `pages/settings/` |
| 3 | Anciennes routes `/app/apps/*` | Redirects hérités | Supprimer après une release |

## Checklist nouvelle page

- [ ] Groupe existant (sinon amender ce doc).
- [ ] Entrée dans `merchant-nav.ts` (ou whitelist deep-link + test).
- [ ] Libellés i18n FR/EN/AR = titre page = breadcrumb.
- [ ] Permissions / flags (`wmsEnabled`, `lotsEnabled`, modules).
