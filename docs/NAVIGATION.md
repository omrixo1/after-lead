# Navigation After Lead — architecture figée

> **Règle d’or** : toute nouvelle page ou tout nouveau réglage doit entrer
> dans cette structure. Si un besoin ne rentre nulle part, on amende ce
> document d’abord (décision explicite), on ne crée pas un nouvel endroit.

## Barre latérale principale (espace marchand)

### Commandes
| Page | Route | Contenu |
|------|-------|---------|
| Liste des commandes | `/app/orders` | Toutes les commandes, drawer, actions |
| Confirmation | `/app/orders/confirmation` | File d’appels des agents |
| Supervision | `/app/orders/supervision` | Contrôle qualité des appels |
| Retours | `/app/orders/returns` | Réception et traitement des retours |
| Manifestes | `/app/orders/manifests` | Bordereaux / manifestes d’expédition |

### Produits
| Page | Route | Contenu |
|------|-------|---------|
| Catalogue | `/app/products` | Produits, variantes, mappings canal |
| Inventaire | `/app/products/inventory` | Niveaux, réceptions, ajustements, transferts |
| Mouvements | `/app/products/movements` | Ledger de stock |
| Catégories | `/app/products/categories` | Arborescence catalogue |
| Synchronisation du stock | `/app/products/stock-sync` | Envoi par boutique, mapping d’emplacements, état |
| Synchronisation catalogue | `/app/products/catalog-sync` | Liaison produits canal ↔ ERP |
| Entrepôts | `/app/products/locations` | Liste simple d’entrepôts — **uniquement si `wmsEnabled=false`** |

Config canonique : `frontend/src/lib/merchant-nav.ts` (`PRODUCTS_NAV`). Un test d’unicité des ids / routes / libellés FR·EN·AR échoue en cas de doublon.

### Approvisionnement
| Page | Route | Contenu |
|------|-------|---------|
| Fournisseurs | `/app/products/approvisionnement/fournisseurs` | Fournisseurs |
| Bons de commande | `/app/products/approvisionnement/bons-de-commande` | Achats |
| Réceptions | `/app/products/approvisionnement/receptions` | Réceptions fournisseur |

### Entrepôt (visible seulement si `wmsEnabled` ; shell entier pour le rôle PREPARATEUR)
| Page | Route | Contenu |
|------|-------|---------|
| Entrepôts & emplacements | `/app/products/locations` | Gauche : liste entrepôts (défaut / type) · droite : zones → emplacements (miroir seul pour fulfillment externe) |
| Rangement | `/app/wms/putaway` | Putaway réception → casiers |
| Préparation | `/app/wms/pick` | Picking / vagues |
| Colisage | `/app/wms/pack` | Pack verify |
| Étiquettes | `/app/wms/labels` | Étiquettes emplacements / produits |

Redirections : `/app/wms/locations` → `/app/products/locations`.

### Réglages (`/app/settings`)
| Groupe | Pages | Contenu |
|--------|-------|---------|
| Personnel | Mon compte · Apparence · Notifications · Sécurité | Préférences de l’utilisateur connecté |
| Espace de travail | Entreprise | Identité légale, logo, paramètres du tenant |
| Canaux | Boutiques · Canaux de vente | Boutiques connectées et canaux de commande |
| Intégrations | Catalogue · Connexions | **Connexion** des services tiers (clés, OAuth, webhooks) |
| Workflow des commandes | Étapes · Règles de stock · Étapes transporteurs · Création de commande | Règles métier du cycle de commande |
| Confirmation | Horaires d’appel · File d’appels · Résultats d’appel · Priorisation · Points & primes | Appels, répartition, outcomes, priorités commandes/agents, points |
| Inventaire | — | Source du stock, choix d’entrepôt, seuils |
| Livraison | — | Transporteurs, tarifs, expédition |
| Utilisateurs & équipes | Utilisateurs · Équipes · Présence | Membres, rôles, permissions |

## Où vit chaque type de réglage

1. **Connecter un service** (clé API, OAuth, secret webhook, test de
   connexion, reconnexion) → **Réglages → Intégrations**. Jamais dans une
   page métier.
2. **Règle métier** (qui fait quoi, seuils, priorités, modes) → la page
   Réglages du domaine : stock → Inventaire ; transporteurs → Livraison ;
   étapes et effets de stock → Workflow ; appels → Confirmation.
3. **Donnée d’exploitation quotidienne** (niveaux, envois par boutique,
   mappings d’emplacements, réception de retours) → pages Commandes /
   Produits, pas les Réglages.
4. **Préférence personnelle** (thème, langue, notifications) → Personnel.
   L’apparence se limite à : thème, taille du texte, densité, animations
   réduites (le système de tokens en dessous reste libre d’évoluer).
5. **Identité et accès** (entreprise, utilisateurs, rôles) → Espace de
   travail / Utilisateurs & équipes.

## Pages actuellement en violation (à migrer, pas à étendre)

| # | Endroit | Violation | Cible |
|---|---------|-----------|-------|
| 1 | Réglages → Livraison/:provider (`pages/apps/AppsDetailPage.tsx`, `FulfillmentAppPage`) | Connexion et configuration transporteur hors Intégrations (Intigo y est déjà ; Shipper y renvoie) | Réglages → Intégrations, détail par provider |
| 2 | `pages/apps/ShopifyMerchantFlow.tsx`, `WooCommerceMerchantFlow.tsx` | Composants de connexion réutilisés par Canaux/Intégrations mais hébergés dans l’ancien dossier « apps » | `pages/settings/` (dossier des réglages) |
| 3 | Entrepôts & emplacements (correspondance boutique) | Frontière : mapping canal proche d’un réglage d’intégration, conservé près des entrepôts par choix d’exploitation | Toléré — documenté ici ; tout nouveau mapping canal reste dans Intégrations |
| 4 | Anciennes routes `/app/apps/*` | Redirections héritées encore actives | Supprimer après une release sans lien entrant |

## Checklist pour toute nouvelle page

- [ ] Elle entre dans un groupe existant ci-dessus (sinon, amender ce doc).
- [ ] Connexion tierce → Intégrations ; règle métier → Réglages du domaine.
- [ ] Aucun réglage global dans une page d’exploitation (drawer, file).
- [ ] Libellés i18n FR/EN/AR, composants `Button`/`Switch` du design system.
