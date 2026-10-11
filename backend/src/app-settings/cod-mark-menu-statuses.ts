/** Statuts du menu « Marquer » (table COD) — configurables par super-admin. */
export const COD_MARK_MENU_STATUSES = [
  'called',
  'callback_scheduled',
  'unreachable',
  'busy',
  'wrong_number',
  'other',
  'disqualified',
  'duplicate',
] as const

export type CodMarkMenuStatus = (typeof COD_MARK_MENU_STATUSES)[number]

export const COD_MARK_MENU_STATUS_SET = new Set<string>(COD_MARK_MENU_STATUSES)

export const DEFAULT_COD_ENABLED_MARK_STATUSES: readonly string[] = [...COD_MARK_MENU_STATUSES]

/** Libellés par défaut (ERP) ; surcharges stockées en JSON avec le code statut. */
export const COD_MARK_MENU_DEFAULT_LABELS: Record<CodMarkMenuStatus, string> = {
  called: 'Appelé',
  callback_scheduled: 'Rappel planifié…',
  unreachable: 'Injoignable',
  busy: 'Occupé',
  wrong_number: 'Mauvais numéro',
  other: 'Autre',
  disqualified: 'Annulée',
  duplicate: 'Doublon',
}
