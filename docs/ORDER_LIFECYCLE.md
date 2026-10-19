# Cycle de vie des commandes

Quatre couches. Les codes de statut sont **stables** : on ne les renomme pas. L’interface n’affiche que les libellés i18n ou le nom d’étape marchand.

## Couche 1 — Cycle système

Source unique : `backend/src/apps/core/lifecycle.ts`. `order-status.ts` et les effets stock lisent ce registre.

| Code | Phase | Terminal | File | SLA | Métrique |
|------|--------|----------|------|-----|----------|
| `PENDING` | confirmation | non | confirmation | 24 h | — |
| `POSTPONED` | confirmation | non | confirmation | 48 h | — |
| `UNREACHABLE` | confirmation | non | — | 72 h | — |
| `CONFIRMED` | confirmation | non | — | 24 h | confirmée |
| `AWAITING_STOCK` | preparation | non | — | 72 h | — |
| `PACKING` | preparation | non | — | 8 h | — |
| `AT_FULFILLMENT` | preparation | non | — | 48 h | — |
| `READY_TO_SHIP` | preparation | non | — | 12 h | — |
| `SHIPPED` | transit | non | — | 72 h | — |
| `OUT_FOR_DELIVERY` | transit | non | — | 24 h | — |
| `DELIVERY_FAILED` | exception | non | relance livraison | 48 h | — |
| `DELIVERED` | outcome | non | — | 168 h | livrée |
| `PAID` | outcome | non | — | — | livrée |
| `RETURN_IN_TRANSIT` | exception | non | — | 72 h | — |
| `RETURNED` | outcome | oui | — | — | retournée |
| `CANCELLED` | outcome | oui | — | — | — |

`PAID` n’est pas terminal : un retour reste possible. `RETURNED` et `CANCELLED` n’ont pas de sortie utile (`CANCELLED` peut être réouverte vers l’attente, le report, la confirmation ou le stock).

### Qui peut franchir une transition

- **agent** : file d’appels, tableau, tiroir, actions groupées. Jamais vers `PACKING`, `READY_TO_SHIP`, `SHIPPED`, `AT_FULFILLMENT` (cibles réservées au pipeline).
- **fulfillment** : envoi en préparation, scan / colis prêt, manifeste.
- **carrier** : statuts de tournée, plus les mêmes arêtes que l’agent quand le livreur met à jour.
- **channel** : webhook boutique. Annulation tant que la commande est `PENDING` ou `CONFIRMED`, ou montée de rang (un hint externe ne fait pas reculer la commande).
- **system** : promotions de stock, undo, jobs. Peut les arêtes agent, et `AWAITING_STOCK` → `CONFIRMED` / `PENDING`.

L’effet stock d’une arête est celui de `resolveStockEffect` (réserve, libération, sortie, retour, ou rien). `AT_FULFILLMENT` libère la réserve : le stock miroir du fulfillment est la source de vérité, il n’y a pas de second `SHIP`.

`OrderStatusHistory` porte `enteredAt` et `exitedAt`. La ligne ouverte (`exitedAt` null) est le temps passé dans le statut courant. Les exports et `GET /orders/lifecycle` exposent les **codes**. Les libellés FR/EN ne servent qu’à l’affichage.

## Couche 2 — Événements (outbox)

Chaque transition et chaque action clé écrit un `OrderEvent` **dans la même transaction** que le changement.

Types : `order.created`, `order.status_changed`, `order.confirmed`, `order.postponed`, `order.unreachable`, `order.cancelled`, `order.stock_awaiting`, `order.stock_reserved`, `order.sent_to_preparation`, `order.sent_to_fulfillment`, `order.label_printed`, `order.packed`, `order.shipped`, `order.out_for_delivery`, `order.delivery_failed`, `order.delivered`, `order.paid`, `order.returned`, `order.stage_changed`, `confirmation.attempt_logged`, `order.sla_breached`.

Charge utile : `eventId`, `type`, `version`, `occurredAt`, `tenantId`, `orderId`, statuts et étapes avant/après, acteur (`user` / `system` / `integration`), `source`, instantané (montant, gouvernorat, boutique, ids produits).

Le dispatcher prend les lignes `PENDING` avec `FOR UPDATE SKIP LOCKED`, les remet en file avec backoff, puis en dead letter après 5 essais. Un reçu `(eventId, consumer)` rend chaque consommateur idempotent. Consommateurs : SSE, notifications in-app, compteurs analytics, automatisations, et plus tard les webhooks sortants marchands.

Un job compare `enteredAt` au SLA du registre et émet `order.sla_breached` une fois par séjour dans le statut.

## Couche 3 — Étapes marchandes

`OrderStage` appartient au tenant : nom, description, couleur, position, activée, défaut (un par statut global), équipes. Elle pointe vers **un** code global. La commande a `status` (global) et `stageId`. Les automatisations référencent l’id : renommer l’étape ne casse rien.

- Même statut global : déplacement libre, sans effet stock.
- Autre statut global : uniquement une transition du registre.
- Un changement système pose l’étape **par défaut** du nouveau statut, sauf règle d’issue d’appel.
- Onglets Commandes = étapes activées visibles par l’équipe. Propriétaire et admin voient tout.
- Réglages → Workflow des commandes.

## Couche 4 — Automatisations

Réglages → Automatisations. Une règle = déclencheur + conditions + actions.

- Déclencheur : un type d’événement, ou un délai (« reste dans ce statut ou cette étape plus de N heures », via `order.sla_breached` ou le séjour).
- Conditions : statut global, étape, boutique / provider, gouvernorat, tranche de montant, produits, tentatives, transporteur ou fulfillment, fenêtre horaire.
- Actions, toujours par les services existants et journalisées : déplacer vers une étape du même statut, exécuter une transition valide (annuler, envoyer au fulfillment), assigner une équipe, poser un tag, planifier un rappel, notifier l’équipe.
- Sécurité : profondeur max 3, une règle ne se redéclenche pas par sa propre action sur la même commande, plafond d’exécutions, essai à blanc sur les 20 dernières commandes, activation, journal.

Modèles fournis désactivés : injoignable après 3 tentatives, livrée depuis 7 jours sans paiement, montant > 300 TND, échec de livraison vers la file de relance.
