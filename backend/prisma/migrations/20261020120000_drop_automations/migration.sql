-- Les Automatisations sont retirées. Le code reste dans l’historique git
-- (63012d6 et suivants) ; la spec de reconstruction vit dans docs/AUTOMATIONS_FUTURE.md.
-- On garde Order.tags, Order.assignedTeamId et Order.assignedUserId : ils servent
-- aussi à l’attribution automatique et aux vues commandes.
DROP TABLE IF EXISTS "AutomationExecution";
DROP TABLE IF EXISTS "AutomationRule";
