# Cycle de vie des commandes

Quatre couches. Les codes de statut sont **stables** : on ne les renomme pas. L’interface n’affiche que les libellés i18n ou le nom d’étape marchand.

## Couche 1 — Cycle système

Source unique : `backend/src/apps/core/lifecycle.ts`. `order-status.ts` et les effets stock lisent ce registre.

| Code | Phase | Terminal | File | SLA | Métrique |
|------|--------|----------|------|-----|----------|
| `PENDING` | confirmation | non | confirmation | 24 h | — |
| `POSTPONED` | confirmation | non | confirmation | 48 h | — |
| `ON_HOLD` | exception | non | hors files | 72 h | — |
| `UNREACHABLE` | confirmation | non | — | 72 h | — |
| `CONFIRMED` | confirmation | non | — | 24 h | confirmée |
| `AWAITING_STOCK` | preparation | non | — | 72 h | — |
| `PACKING` | preparation | non | — | 8 h | — |
| `AT_FULFILLMENT` | preparation | non | — | 48 h | — |
| `READY_TO_SHIP` | preparation | non | — | 12 h | — |
| `STORE_PICKUP` | transit | non | — | 72 h | — |
| `SHIPPED` | transit | non | — | 72 h | — |
| `OUT_FOR_DELIVERY` | transit | non | — | 24 h | — |
| `DELIVERY_FAILED` | exception | non | relance livraison | 48 h | — |
| `LOST` | exception | oui, sauf retrouvée | — | — | — |
| `DELIVERED` | outcome | non | — | 168 h | livrée |
| `PARTIALLY_DELIVERED` | outcome | non | — | 72 h | livrée |
| `PAID` (Encaissement reçu) | outcome | non | — | — | livrée |
| `RETURN_IN_TRANSIT` | exception | non | — | 72 h | — |
| `RETURN_REQUESTED` | exception | non | — | 48 h | — |
| `EXCHANGE_REQUESTED` | exception | non | — | 48 h | — |
| `RETURN_QC` | exception | non | — | 24 h | — |
| `RETURNED` | outcome | oui | — | — | retournée |
| `CANCELLED` | outcome | oui | — | — | — |

`PAID` n’est pas terminal : un retour reste possible. `RETURNED` et `CANCELLED` n’ont pas de sortie. `LOST` est terminal, sauf retrouvée : le transporteur, le fulfillment ou le système peut revenir à `SHIPPED`, et le drapeau `carrierClaim` retombe. Le menu agent ne propose pas cette sortie. `CANCELLED` peut être réouverte vers l’attente, le report, la confirmation ou le stock.

`ON_HOLD` est une pause manuelle. Elle n’entre ni dans la file de confirmation ni dans la file de relance. La reprise n’accepte que le statut enregistré dans `holdResumeStatus`. Si une réserve existait, elle est gardée pendant la pause.

After Lead est **COD uniquement** : aucun paiement en ligne, par carte ou prépayé. Les anciens statuts `AWAITING_PAYMENT` et `REFUNDED` ont quitté le registre le 2026-10-20 (migration `20261020170000_cod_only` : les commandes concernées sont reparties en `PENDING` / `CANCELLED` avec une note interne, et leurs étapes ont été supprimées). L’enum base de données conserve les deux valeurs pour l’historique, mais aucune transition ne les produit ni ne les accepte.

`PAID` signifie **Encaissement reçu** : le transporteur ou le prestataire fulfillment a reversé au marchand l’argent encaissé en espèces à la livraison. Il n’est posé que par la réconciliation transporteur/fulfillment, ou manuellement par un `OWNER` / `TENANT_ADMIN` qui fournit le montant reversé et une référence (`codCollectedAmount`, `codCollectionRef`). Jamais par un canal : le statut financier Shopify/WooCommerce est ignoré pour le cycle de vie, et un paiement en ligne détecté chez le canal pose seulement le tag `online_payment` (à vérifier) — la commande reste traitée en COD. `isCod` vaut donc toujours vrai, et le bordereau affiche toujours « Montant à payer : X TND ».

`PARTIALLY_DELIVERED` exige les lignes gardées et le montant encaissé. Si le stock est encore réservé, seules les quantités gardées sortent (`SHIP`) et le reste est libéré. Si le colis est déjà sorti, les quantités refusées suivent le retour (`RETURN_IN`) et `returnReason` vaut `PARTIAL_REFUSAL`. La suite du reste passe par `RETURN_IN_TRANSIT`.

### Attributs, pas des statuts

- Motifs typés : `OrderCancelReason`, `DeliveryFailureReason`, `OrderReturnReason`. Ils sont posés sur la commande au moment de la transition, sans créer de code de statut.
- Échange : `exchangeOfOrderId` relie la nouvelle commande à celle d’origine.
- Report de livraison : `deliveryRescheduleAt`, le statut de tournée ne change pas.
- Signalement : tags `suspect`, `duplicate` et `online_payment` (paiement en ligne détecté chez le canal, à vérifier — la commande reste COD) (`ORDER_FLAG_TAGS`).
- Perte : `carrierClaim` passe à vrai en entrant dans `LOST`.

`STORE_PICKUP` part de `CONFIRMED` ou `READY_TO_SHIP`. Le stock reste réservé jusqu’à `DELIVERED` (sortie) ou `CANCELLED` (libération). Le scanner indique de ne pas remettre le colis au livreur.

`RETURN_REQUESTED` part d’une commande livrée ou payée. Le client peut retirer la demande (`DELIVERED`) ou lancer le transit (`RETURN_IN_TRANSIT`).

`EXCHANGE_REQUESTED` part aussi d’une livraison. L’accepter crée une commande `PENDING` liée par `exchangeOfOrderId` et fait passer l’originale en `RETURN_REQUESTED`.

`RETURN_QC` suit `RETURN_IN_TRANSIT`. Le stock ne bouge qu’au passage en `RETURNED`, avec la décision par ligne (remis en stock ou endommagé).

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

Types : `order.created`, `order.status_changed`, `order.confirmed`, `order.postponed`, `order.on_hold`, `order.unreachable`, `order.cancelled`, `order.stock_awaiting`, `order.stock_reserved`, `order.sent_to_preparation`, `order.sent_to_fulfillment`, `order.label_printed`, `order.packed`, `order.shipped`, `order.out_for_delivery`, `order.delivery_failed`, `order.lost`, `order.delivered`, `order.partially_delivered`, `order.paid`, `order.returned`, `order.stage_changed`, `confirmation.attempt_logged`, `order.sla_breached`.

Charge utile : `eventId`, `type`, `version`, `occurredAt`, `tenantId`, `orderId`, statuts et étapes avant/après, acteur (`user` / `system` / `integration`), `source`, instantané (montant, gouvernorat, boutique, ids produits).

Le dispatcher prend les lignes `PENDING` avec `FOR UPDATE SKIP LOCKED`, les remet en file avec backoff, puis en dead letter après 5 essais. Un reçu `(eventId, consumer)` rend chaque consommateur idempotent. Consommateurs : SSE temps réel et compteurs journaliers `OrderDailyCounter`. Les webhooks sortants marchands et une future couche d’automatisations (voir `docs/AUTOMATIONS_FUTURE.md`) se brancheront au même endroit.

Un job compare `enteredAt` au SLA du registre et émet `order.sla_breached` une fois par séjour dans le statut.

## Couche 3 — Étapes marchandes

`OrderStage` appartient au tenant : nom, description, couleur, position, activée, défaut (un par statut global), équipes. Elle pointe vers **un** code global. La commande a `status` (global) et `stageId`. Tout ce qui référence une étape utilise son id : renommer l’étape ne casse rien.

- Même statut global : déplacement libre, sans effet stock.
- Autre statut global : uniquement une transition du registre.
- Un changement système pose l’étape **par défaut** du nouveau statut, sauf règle d’issue d’appel.
- Onglets Commandes = étapes activées visibles par l’équipe. Propriétaire et admin voient tout.
- Réglages → Workflow des commandes.

## Au-dessus des trois couches

Pas de moteur de règles pour le moment : les Automatisations ont été retirées le 2026-10-20 et seront reconstruites autrement. La spec est gardée dans `docs/AUTOMATIONS_FUTURE.md`. Les comportements qu’elles couvraient restent natifs : l’échec de livraison alimente la file de relance, l’injoignable passe par les résultats d’appel configurables, et `OrderSlaScheduler` émet `order.sla_breached`.
