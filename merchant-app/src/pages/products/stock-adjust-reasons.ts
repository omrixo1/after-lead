/** Motifs d’ajustement envoyés tels quels à l’API (stockés dans les mouvements — donnée, non traduite). i18n-ignore-file */
export const ADJUST_REASON_IDS = {
  inventory: 'Inventaire',
  breakage: 'Casse',
  loss: 'Perte',
  correction: 'Correction',
} as const

export const MANUAL_CORRECTION_REASON = 'Correction manuelle'

/** Motifs des déplacements entre buckets (QC / endommagé / rebut), même contrat que ci-dessus. */
export const BUCKET_MOVE_REASONS = {
  release: 'Remettre en vente',
  markDamaged: 'Marquer endommagé',
  scrap: 'Mettre au rebut',
} as const

export type BucketMoveAction = keyof typeof BUCKET_MOVE_REASONS
