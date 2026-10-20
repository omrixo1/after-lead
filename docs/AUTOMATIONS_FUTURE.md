# Automatisations — spec pour la reconstruction

Les Automatisations ont été retirées le 2026-10-20 (page Réglages, API `/automations`, moteur, tables `AutomationRule` et `AutomationExecution`). Le code d’origine reste dans l’historique git, à partir de `63012d6` (*feat(orders): run automations from lifecycle events*). Ce document garde la spec pour reconstruire la fonctionnalité autrement.

## Modèle en trois couches (à conserver)

1. **Cycle de vie fixe** — le registre des statuts globaux (`backend/src/apps/core/lifecycle.ts`). Transitions, effets de stock, métriques et SLA y sont déclarés. C’est la source de vérité.
2. **Événements** — chaque transition écrit un `OrderEvent` dans la même transaction (outbox). Le dispatcher réclame les lignes `PENDING` avec `FOR UPDATE SKIP LOCKED`, rejoue avec backoff, passe en dead letter après 5 essais. Un reçu `(eventId, consumer)` rend chaque consommateur idempotent.
3. **Étapes marchandes** — `OrderStage` par tenant, une seule par défaut et activée par statut global. Une règle référence l’**id** de l’étape : renommer l’étape ne casse rien.

## Ce que la v1 faisait

Une règle = déclencheur + conditions + actions, par tenant, désactivée par défaut.

- **Déclencheurs** : un type d’événement (`order.created`, `order.unreachable`…), ou un séjour (« reste dans ce statut ou cette étape plus de N heures »), balayé par un cron toutes les 10 minutes sur les lignes `OrderStatusHistory` encore ouvertes.
- **Conditions** : statut global, étapes, boutique / provider, gouvernorat, tranche de montant, produits, nombre de tentatives, taux de retour du client, fenêtre horaire.
- **Actions**, toujours via les services existants : déplacer vers une étape du même statut global, exécuter une transition valide du registre, assigner une équipe ou un utilisateur, poser / retirer un tag, planifier un rappel, notifier l’équipe.
- **Sécurité** : profondeur maximale 3 (une action qui émet un événement ne peut pas enchaîner indéfiniment), une règle ne se redéclenche pas par sa propre action sur la même commande, plafond de 30 exécutions appliquées par règle et par heure, essai à blanc sur les 20 dernières commandes sans rien écrire, journal d’exécutions (appliquée / ignorée / test).

Modèles fournis, installés désactivés :

| Modèle | Déclencheur | Action |
| --- | --- | --- |
| Injoignable 3 fois → Rappel demain | événement `order.unreachable`, ≥ 3 tentatives | déplacer vers l’étape « Rappel demain » |
| Livrée depuis 7 j sans paiement → alerte | séjour `DELIVERED` > 168 h | notifier l’équipe |
| Commande > 300 TND → équipe VIP | événement `order.created`, montant > 300 | assigner l’équipe VIP |
| Échec livraison → file de relance | événement `order.delivery_failed` | notifier l’équipe Livraison |

## Ce qui reste natif (pas besoin de règle)

- **Échec de livraison** : la commande `DELIVERY_FAILED` alimente la file de relance livraison.
- **Injoignable** : les résultats d’appel configurables (Réglages → Confirmation → Résultats d’appel) portent les relances, les délais, le plafond de tentatives et l’étape d’échec.
- **SLA** : `OrderSlaScheduler` émet `order.sla_breached` une fois par séjour dans le statut.
- **Consommateurs actuels de l’outbox** : SSE temps réel et compteurs journaliers `OrderDailyCounter`. Les prochains (webhooks sortants marchands, notifications) se branchent au même endroit.

## Pistes pour la reconstruction

- Déclencher depuis l’outbox avec un consommateur dédié et son reçu, plutôt qu’un service appelé en dur par le dispatcher.
- Rendre le dwell (séjour) événementiel : programmer l’échéance à l’entrée dans le statut au lieu de balayer l’historique.
- Versionner les règles et garder un journal consultable avant d’autoriser l’activation.
- Garder les garde-fous : profondeur, auto-déclenchement, plafond horaire, essai à blanc obligatoire avant activation.
