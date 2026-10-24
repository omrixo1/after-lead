/** Aide embarquée (recherche full-text simple pour searchHelpDocs). */
export type HelpDoc = { id: string; title: string; body: string; tags: string[] }

export const HELP_DOCS: HelpDoc[] = [
  {
    id: 'connect-carrier',
    title: 'Comment connecter un transporteur',
    tags: ['transporteur', 'carrier', 'shipping', 'intigo', 'shipper'],
    body: `Réglages → Intégrations → Transporteurs. Choisissez Intigo, Shipper ou un autre partenaire, connectez le compte, puis mappez les étapes transporteur aux étapes After Lead (Réglages → Livraison → Étapes transporteur). Les tarifs se configurent dans Réglages → Livraison → Tarifs.`,
  },
  {
    id: 'confirmation-queue',
    title: 'File de confirmation',
    tags: ['confirmation', 'appels', 'cod'],
    body: `Commandes → Confirmation. Les agents traitent les appels COD. Les résultats (confirmé, injoignable, rappel…) mettent à jour le statut. Les rappels planifiés réapparaissent automatiquement.`,
  },
  {
    id: 'metrics-home',
    title: 'Métriques Accueil',
    tags: ['métriques', 'kpi', 'taux', 'livraison'],
    body: `L’Accueil utilise GET /dashboard/overview (docs/METRICS.md). Taux de confirmation = confirmées / traitées. Taux de livraison = livrées / remises au transporteur. Un AGENT ne voit que ses propres stats.`,
  },
  {
    id: 'inventory-stock',
    title: 'Stock et inventaire',
    tags: ['stock', 'inventaire', 'produit'],
    body: `Produits → Inventaire. Source de stock configurable (After Lead ou canal). Les mouvements (Entrant, Sortant, Ajustement) sont journalisés. Les règles de stock lient les étapes commande aux compartiments.`,
  },
  {
    id: 'orders-search',
    title: 'Retrouver une commande',
    tags: ['commande', 'recherche', 'suivi'],
    body: `Commandes → liste : recherche par référence, téléphone, nom. Le détail montre l’historique de statut, les tentatives d’appel et l’expédition. Vous pouvez citer une commande avec @ dans l’assistant.`,
  },
]

export function searchHelpDocs(query: string, limit = 5): HelpDoc[] {
  const q = query.trim().toLowerCase()
  if (!q) return HELP_DOCS.slice(0, limit)
  const terms = q.split(/\s+/).filter(Boolean)
  const scored = HELP_DOCS.map((doc) => {
    const hay = `${doc.title} ${doc.body} ${doc.tags.join(' ')}`.toLowerCase()
    const score = terms.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0)
    return { doc, score }
  })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
  return (scored.length ? scored.map((r) => r.doc) : HELP_DOCS).slice(0, limit)
}
