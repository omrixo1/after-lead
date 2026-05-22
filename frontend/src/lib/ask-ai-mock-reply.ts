import { AFTER_LEAD_AI_PRODUCT_NAME } from '@/lib/after-lead-ai-brand'

const DEFAULT_REPLY = `Je suis **${AFTER_LEAD_AI_PRODUCT_NAME}**, l’assistant de votre ERP. La connexion aux données en temps réel arrive bientôt.

En attendant, vous pouvez me demander par exemple :
- un résumé des commandes COD en attente ;
- les niveaux de stock critiques ;
- une lecture des performances Meta Ads ;
- les fournisseurs avec retards de livraison.

Reformulez votre question avec le module concerné (commandes, stock, finance, CRM…) pour obtenir une réponse plus ciblée.`

function includesAny(text: string, terms: string[]) {
  const lower = text.toLowerCase()
  return terms.some((t) => lower.includes(t))
}

export function buildAskAiMockReply(userMessage: string): string {
  const q = userMessage.trim()
  if (!q) return DEFAULT_REPLY

  if (includesAny(q, ['commande', 'order', 'cod', 'shopify', 'livraison'])) {
    return `**Commandes** — bientôt je pourrai interroger vos commandes Shopify / COD en direct.

Pour l’instant, ouvrez **Orders → All Orders** ou **Confirmation** pour le détail. Posez-moi une question précise (statut, canal, date) et je préparerai la requête adaptée dès l’API assistant sera branchée.`
  }

  if (includesAny(q, ['stock', 'inventaire', 'inventory', 'rupture', 'sku'])) {
    return `**Stock** — l’assistant pourra croiser niveaux par entrepôt, canal et alertes de rupture.

Consultez **Inventory → Stock Levels** pour la vue actuelle. Indiquez un SKU ou un canal si vous voulez un filtre ciblé dans une prochaine version.`
  }

  if (includesAny(q, ['meta', 'ads', 'publicité', 'campagne', 'utm'])) {
    return `**Meta Ads** — les métriques synchronisées (dépenses, ROAS, conversions) seront interrogeables ici.

La page **Analytics → Meta Ads** contient déjà vos tableaux et graphiques. Demandez par exemple « ROAS des 7 derniers jours » quand l’API sera active.`
  }

  if (includesAny(q, ['finance', 'marge', 'ca', 'chiffre', 'tnd', 'revenu'])) {
    return `**Finance** — je pourrai résumer CA, marges et flux par canal.

Utilisez **Corporate → Finance** pour les chiffres actuels. Précisez période et canal (ex. « marge TND ce mois ») pour affiner la réponse future.`
  }

  if (includesAny(q, ['fournisseur', 'supplier', 'crm', 'client'])) {
    return `**CRM / Fournisseurs** — recherche contacts, historique achats et retards à venir.

**Network → CRM** et **Suppliers** couvrent ces données aujourd’hui. Décrivez le fournisseur ou le client recherché.`
  }

  if (includesAny(q, ['bonjour', 'salut', 'hello', 'aide', 'help'])) {
    return `Bonjour. Je suis **${AFTER_LEAD_AI_PRODUCT_NAME}**, votre copilote ERP.

Dites-moi ce que vous voulez analyser : commandes, stock, publicité Meta, finance ou réseau. Les réponses s’appuieront sur vos données dès que le backend assistant sera connecté.`
  }

  return DEFAULT_REPLY
}
