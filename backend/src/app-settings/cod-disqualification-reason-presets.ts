/** Motifs proposés lors du passage manuel en « Annulée » (statut COD) — configurables par super-admin. */
export const COD_DISQUALIFICATION_REASON_PRESETS = [
  {
    slug: 'contre_indication',
    label:
      'Contre-indication : maladie cardiovasculaire, asthme, sous anti-dépresseurs, femme enceinte et allaitante, maladie gastrique',
  },
  { slug: 'commande_test', label: 'Commande test' },
  { slug: 'client_annule_commande', label: 'Le client a annulé la commande' },
  { slug: 'produit_hors_stock', label: 'Produit hors stock' },
  { slug: 'client_non_serieux', label: "Client n'est pas sérieux" },
  { slug: 'client_change_davis', label: "Client a changé d'avis" },
  {
    slug: 'produit_non_conforme',
    label: 'Produit non conforme à ses besoins',
  },
  /** Réservé au passage automatique (plafond d’appels) — motif affiché lors du passage en annulée automatique. */
  { slug: 'tentatives_appel_max', label: "Tentatives d'appel maximum atteintes" },
] as const

export type CodDisqualificationReasonSlug =
  (typeof COD_DISQUALIFICATION_REASON_PRESETS)[number]['slug']

export const COD_DISQUALIFICATION_REASON_SLUGS: readonly string[] =
  COD_DISQUALIFICATION_REASON_PRESETS.map((r) => r.slug)

export const COD_DISQUALIFICATION_REASON_SET = new Set<string>(
  COD_DISQUALIFICATION_REASON_SLUGS,
)

export const DEFAULT_COD_DISQUALIFICATION_REASON_SLUGS: readonly string[] = [
  ...COD_DISQUALIFICATION_REASON_SLUGS,
]
