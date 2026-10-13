# Spec — Push fulfillment / cancel vers Shopify (P1 #11)

> Spécification uniquement — **non implémenté**. À brancher avec le module shipping.

## Objectifs

1. Quand une commande After Lead passe **SHIPPED** (avec numéro de tracking), pousser fulfillment + tracking vers Shopify.
2. Quand un agent **annule** une commande `PENDING` / `CONFIRMED`, optionnellement annuler sur Shopify (setting tenant).

## Prérequis

- Capability flags : remettre `pushFulfillment: true` et `cancel: true` seulement après implémentation.
- Scopes déjà demandés : `write_orders`, `write_merchant_managed_fulfillment_orders`.
- Connexion `CONNECTED` avec `accessToken`.

## Setting tenant (proposé)

```json
{
  "shopify": {
    "pushFulfillmentOnShip": true,
    "cancelOnShopifyWhenAgentCancels": false
  }
}
```

## Fulfillment push

1. Trigger : transition statut → `SHIPPED` (ou événement shipping module).
2. Résoudre `fulfillmentOrders` GraphQL pour `order.externalId`.
3. `fulfillmentCreateV2` / `fulfillmentOrderLineItems` avec `trackingInfo { number, url, company }`.
4. Idempotence : stocker `settings.lastFulfillmentPushAt` / external fulfillment id sur Order.
5. Erreurs 401 → `recordAuthFailure` ; autres → `lastError` non bloquant pour le flux After Lead.

## Cancel push

1. Trigger : agent cancel si status ∈ {PENDING, CONFIRMED} **et** setting ON.
2. Mutation `orderCancel` (ou REST cancel) avec reason.
3. Ne pas cancel Shopify si déjà `cancelFlagged` / shipped.

## Hors scope v1

- Retours, partial fulfillments multi-colis, refunds.
