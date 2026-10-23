# Métriques — Accueil marchand (`/app`)

Source unique de vérité des indicateurs affichés sur la page **Accueil**.
Tous les chiffres sont calculés côté serveur par
`backend/src/dashboard/dashboard.service.ts` (`GET /dashboard/overview`),
jamais dans le navigateur. Définitions figées : tout changement passe par
ce document **et** le service.

## Filtres et périodes

- **Période** : Aujourd'hui, 7 jours, 30 jours, Ce mois, Mois dernier,
  Personnalisé (`from`/`to` inclusifs, bornes à minuit).
- **Période précédente équivalente** : même durée, immédiatement avant la
  période courante. Chaque KPI affiche un delta
  \((courant - précédent) / précédent\) en %, `null` si le précédent vaut 0
  (l’UI affiche alors « Nouveau » si le courant > 0, sinon « — »).
  Vert / rouge seulement pour un changement significatif ; gris pour ±0 %.
- **Base de date** :
  - `created` (**Date de création**) : l'univers est l'ensemble des
    commandes **créées** dans la période ; les compteurs lisent leur statut
    courant.
  - `action` (**Date d'action**) : les compteurs Confirmées / Expédiées /
    Livrées / Retournées / Annulées comptent les commandes **distinctes**
    ayant atteint le statut dans la période (transitions
    `OrderStatusHistory`). Le CA et l'Encaissé suivent les transitions
    « livrée » et « payée » de la période. Commandes / Commandes réelles /
    tops produits / clients restent en base création.
- **Filtres** : membres (commandes `assignedUserId`, appels
  `agentUserId`), boutique (`connectionId`), canal (`source` ou provider
  de la connexion).
- **Permissions** : OWNER / TENANT_ADMIN voient tout. Un AGENT est forcé à
  `memberIds = [lui-même]` côté serveur (`restricted: true`) et ne voit que
  ses statistiques.
- **Cache** : 60 s en mémoire, par tenant + filtres + acteur. `generatedAt`
  indique l'instant de calcul (« Mis à jour il y a Xs »).

## Définitions

| Indicateur | Définition exacte |
|---|---|
| **Commandes** | Commandes créées dans la période (après filtres). « Montant total dû » = somme de `total`. |
| **Commandes réelles** | Commandes − doublons − tests. **Doublon** : tag `duplicate` ou issue d'appel `duplicate`. **Test** : tag `test` ou issue d'appel `test_order` (tentatives non annulées). « Doublons retirés » = doublons + tests retirés. |
| **Confirmées** | Base création : `confirmedAt` renseigné ou statut ≥ confirmé (CONFIRMED, PACKING, READY_TO_SHIP ou tout statut d'expédition/livraison). Base action : commandes distinctes passées à CONFIRMED. |
| **Expédiées (remises au transporteur)** | Statuts AT_FULFILLMENT, SHIPPED, OUT_FOR_DELIVERY, DELIVERY_FAILED, DELIVERED, PAID, PARTIALLY_DELIVERED, RETURN_IN_TRANSIT, RETURNED (base action : première remise distincte AT_FULFILLMENT/SHIPPED/OUT_FOR_DELIVERY). |
| **Livrées** | Statuts DELIVERED, PAID, PARTIALLY_DELIVERED. |
| **Retournées** | Statut RETURNED. |
| **Annulées** | Statut CANCELLED. |
| **En attente** | Hors période : commandes du tenant **actuellement** en PENDING, AWAITING_STOCK, POSTPONED ou UNREACHABLE (toutes périodes). |
| **Traitées** | Confirmées + Annulées (dénominateur du taux de confirmation). |
| **Taux de confirmation** | Confirmées / Traitées. |
| **Taux de livraison** | Livrées / Remises au transporteur. |
| **Taux de retour** | Retournées / Remises au transporteur. |
| **Chiffre d'affaires** | Somme de `total` des commandes livrées. |
| **Encaissé** | Commandes PAID : somme de `codCollectedAmount` si renseigné, sinon `total` (COD réellement reçu). |
| **Panier moyen** | Chiffre d'affaires / Livrées. |
| **Coût de livraison** | Somme des `deliveryFee` **connus** des commandes remises ; « / vente » = ce total / Remises. `deliveryCostKnown` indique sur combien de remises le calcul repose. |
| **Délai moyen de livraison** | Par transporteur : moyenne (heures) entre la première transition « remise » et la première transition « livrée » (`OrderStatusHistory`). |

Les taux sont arrondis à 0,1 % et valent `null` quand le dénominateur est 0
(affichés « — »).

## Centre d'appels

Issues (`ConfirmationAttempt.outcome`, tentatives annulées `undoneAt`
exclues) regroupées :

- **Confirmées** : `confirmed`
- **Annulées** : `cancelled`, `rejected`, `price_refuse`,
  `delivery_refuse`, `do_not_call`
- **Injoignables** : `no_answer`, `busy`, `phone_off`
- **Rappels** : `recall`, `hesitant`, `postpone`
- **Autres** : le reste (`duplicate`, `test_order`, `fake_number`, …)

« N appels · N commandes traitées » : tentatives de la période et nombre de
commandes distinctes appelées.

**Table agents** : appels et issues par agent ; **Livrées** = commandes que
l'agent a confirmées (transition CONFIRMED dont il est l'acteur) et qui sont
aujourd'hui livrées/payées/partiellement livrées ; **Taux de livraison des
confirmées** = Livrées / ses commandes confirmées. **Niveau** (sur
confirmées/appels) : Or ≥ 60 %, Argent ≥ 40 %, Bronze ≥ 25 %.

## Livraison, tops, clients, équipe

- **Logistique** par transporteur (`carrier`, ou `shipper` si compte
  fulfillment, sinon livraison interne) : remis, en cours (remis ni livrés
  ni retournés), livrés, retours, taux de livraison, délai moyen.
- **Top produits** : lignes des commandes non annulées créées dans la
  période (agrégat jsonb SQL) : quantité, CA (qté × prix unitaire),
  commandes concernées, taux de retour (commandes retournées contenant le
  produit / commandes du produit). Toujours en base création.
- **Top gouvernorats** : commandes créées par `shippingGov`, part en %.
- **Clients** : téléphones distincts de la période. **Nouveau** : aucune
  commande du tenant avec ce téléphone avant la période (toutes boutiques
  et tous agents). **Taux de retour client** : téléphones ayant au moins une
  commande retournée dans la période / téléphones de la période.
- **Activité de l'équipe** : actions `AuditLog` par utilisateur sur la
  période + présence courante (`AgentPresence`).

## Performance

- Requêtes **agrégées en SQL** (compteurs `FILTER`, jsonb pour les
  produits, CTE pour les clients) ; la période précédente ne rapatrie
  aucune ligne (compteurs seuls, pour les deltas). Index :
  `Order [tenantId, createdAt]`, `[tenantId, status, createdAt]`,
  `OrderStatusHistory [enteredAt]` et `[toStatus, enteredAt]`
  (migration `20261022190000_dashboard_indexes`).
- Les compteurs quotidiens issus de la boîte d'envoi des événements
  (`OrderDailyCounter`, alimenté par le consommateur `analytics`) restent
  la source pour les historiques longs hors de cette page ; l'Accueil
  calcule en direct pour suivre exactement les définitions ci-dessus.
- **Mesuré** (script `backend/scripts/dashboard-perf.ts`, tenant jetable,
  50 000 commandes + 50 000 transitions sur 90 jours, base locale) :
  période 30 jours à froid, cache vide — 5 runs : 490 / 365 / 427 / 383 /
  411 ms, soit **p95 ≈ 490 ms** (cible < 500 ms). Réponse en cache
  (60 s) : ~0 ms.
- Garde-fous : au plus 20 000 commandes et 50 000 transitions rapatriées
  par période (les compteurs SQL, eux, n'ont pas de limite).

Tests : `backend/src/dashboard/dashboard.service.spec.ts` (fixture à
chiffres connus : 8 commandes, issues et historique fixés — chaque
définition ci-dessus y est vérifiée).

## Module Analytique (`/app/analytics`)

Même source de définitions et mêmes filtres (période, base de date,
membres, boutique, canal, deltas). Endpoints
`GET /analytics/reports/:id` (cache 60 s) — reports : `orders`,
`products`, `agents`, `teams`, `confirmations`, `presence`, `delivery`.
Capture associée : `Order.utm*`, `originalLines` + deltas upsell/cross/down
à la confirmation, `Variant.costPrice`, `Order.deliveryFee` /
`CarrierAccount.defaultDeliveryFee`. Tests :
`backend/src/analytics/sell-delta.spec.ts`,
`backend/src/analytics/analytics.service.spec.ts`.

## Module Finance (`/app/finance`)

Gestion financière (pas de comptabilité légale). Montants stockés en
**millimes** (entiers, 1 TND = 1000). Devise toujours `TND`.

| Indicateur | Définition (alignée Accueil / Analytique) |
|---|---|
| **Chiffre d’affaires livré** | `SUM(total)` des commandes `DELIVERED` \| `PAID` \| `PARTIALLY_DELIVERED`. |
| **Encaissé** | Statut `PAID` : `codCollectedAmount` si présent, sinon `total`. |
| **À encaisser** | Livrées non encore `PAID` : somme de `total`. |
| **COGS** | `Variant.costPrice` × qty des lignes (commandes livrées). |
| **Frais livraison & retours** | `shippingTotalCost` ou somme `deliveryFee`+`returnFee`+`relanceFees`+`otherFees`. |
| **Dépenses** | Écritures `FinanceExpense` (hors soft-delete) sur la période. |
| **Salaires & commissions** | Fiches de paie marquées payées (`FinancePayrollRun.paidAt`). |
| **Résultat net** | CA − COGS − frais livr. − dépenses − salaires. **Marge %** = net / CA. |

Rapprochement COD : versements (`FinanceRemittance`) appariés aux commandes ;
passage à `PAID` via `OrderTransitionService` (`source: reconciliation`).
Tests : `backend/src/finance/finance.service.spec.ts`.
