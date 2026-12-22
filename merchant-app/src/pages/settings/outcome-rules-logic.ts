import {
  OUTCOME_COLOR_GROUPS,
  type OutcomeGroupId,
} from '@/lib/call-outcome-groups'
import type { CallOutcomeRule } from '@/lib/confirmation-api'
import type { WorkflowStage } from '@/lib/workflow-api'

/**
 * Logique pure de la section « Résultats d'appel » : groupement, phrases
 * de résumé et comparaison aux défauts. Les définitions métier (classes
 * d'issues, défauts, validation) vivent côté serveur
 * (backend/src/confirmation/call-outcome-rules.ts) ; ce module ne fait
 * que les présenter.
 */

type Translate = (key: string, vars?: Record<string, string | number>) => string

/** @deprecated Prefer OUTCOME_COLOR_GROUPS — kept as a thin alias for settings cards. */
export const OUTCOME_GROUPS: Array<{ id: OutcomeGroupId; outcomes: string[] }> =
  OUTCOME_COLOR_GROUPS.map((g) => ({ id: g.id, outcomes: [...g.outcomes] }))

/** Issues finales : pas de relance, « Étape actuelle » interdite. */
export const FINAL_OUTCOMES: ReadonlySet<string> = new Set([
  'confirmed',
  'cancelled',
  'price_refuse',
  'delivery_refuse',
  'fake_number',
  'wrong_number',
  'duplicate',
  'out_of_zone',
  'do_not_call',
  'product_unavailable',
  'test_order',
  'disqualified',
])

export const RETRY_OUTCOMES: ReadonlySet<string> = new Set([
  'recall',
  'postpone',
  'hesitant',
  'busy',
  'no_answer',
  'phone_off',
  'rejected',
  // `other` defaults to retry but is tenant-configurable — not forced here.
])

export const NO_CONTACT_RETRY_OUTCOMES: ReadonlySet<string> = new Set([
  'busy',
  'no_answer',
  'phone_off',
  'rejected',
])

export const isFinalOutcome = (outcome: string) => FINAL_OUTCOMES.has(outcome)
export const isRetryOutcome = (outcome: string) => RETRY_OUTCOMES.has(outcome)

/** Étape par défaut d'un statut système (isDefault, sinon la première du statut). */
export function defaultStageForStatus(
  stages: WorkflowStage[],
  status: string | null | undefined,
): WorkflowStage | null {
  if (!status) return null
  const ofStatus = stages.filter((s) => s.globalStatus === status)
  return ofStatus.find((s) => s.isDefault) ?? ofStatus[0] ?? null
}

/**
 * Nom affiché d'une étape visée par une règle : l'étape choisie, sinon
 * l'étape par défaut du statut visé, sinon le libellé du statut.
 */
export function stageNameFor(
  stages: WorkflowStage[],
  stageId: string | null,
  status: string | null,
  statusLabels: Record<string, string>,
  labelOf: (stage: WorkflowStage) => string = (stage) => stage.name,
): string | null {
  if (stageId) {
    const stage = stages.find((s) => s.id === stageId)
    if (stage) return labelOf(stage)
  }
  if (status) {
    const fallback = defaultStageForStatus(stages, status)
    return fallback ? labelOf(fallback) : (statusLabels[status] ?? status)
  }
  return null
}

/** « 30 min », « 1 h », « 1 h 30 », « 2 h ». */
export function formatDelay(minutes: number, t: Translate): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return t('settings.outcomes.delay.min', { count: m })
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (rest === 0) return t('settings.outcomes.delay.hour', { count: h })
  return t('settings.outcomes.delay.hourMin', { hours: h, minutes: rest })
}

/**
 * Phrase de résumé d'une règle, en français clair :
 * finale → « → Confirmée » ;
 * relance → « → Reportée · rappel dans 1 h · 5 tentatives max, puis →
 * Annulée (trop de reports) » ; sans contact → « → reste dans l'étape ·
 * nouvel appel dans 1 h · … · compte comme sans réponse ».
 */
export function outcomeSentence(
  rule: CallOutcomeRule,
  stages: WorkflowStage[],
  statusLabels: Record<string, string>,
  t: Translate,
  labelOf?: (stage: WorkflowStage) => string,
): string {
  const target = stageNameFor(stages, rule.targetStageId, rule.targetStatus, statusLabels, labelOf)
  if (!isRetryOutcome(rule.outcome) && !rule.retryable) {
    return target ? t('settings.outcomes.sentence.stage', { stage: target }) : ''
  }
  const head = target
    ? t('settings.outcomes.sentence.stage', { stage: target })
    : t('settings.outcomes.sentence.current')
  const delay = formatDelay(rule.delayMinutes, t)
  const when = rule.countsAsNoContact
    ? t('settings.outcomes.sentence.newCallIn', { delay })
    : t('settings.outcomes.sentence.callbackIn', { delay })
  const failure = stageNameFor(stages, rule.failureStageId, rule.failureStatus, statusLabels, labelOf)
  const tooMany =
    rule.failureStatus === 'CANCELLED' &&
    (rule.outcome === 'recall' ||
      rule.outcome === 'hesitant' ||
      rule.outcome === 'postpone' ||
      (rule.outcome === 'other' && rule.retryable))
  const attempts = t('settings.outcomes.sentence.attempts', { count: rule.maxAttempts })
  const then = failure
    ? `${attempts}, ${t('settings.outcomes.sentence.then', { stage: failure })}${tooMany ? ` (${t('settings.outcomes.sentence.tooManyRecalls')})` : ''}`
    : attempts
  const parts = [head, when, then]
  if (rule.countsAsNoContact) parts.push(t('settings.outcomes.sentence.countsNoAnswer'))
  return parts.join(' · ')
}

const COMPARED_FIELDS: Array<keyof CallOutcomeRule> = [
  'targetStageId',
  'targetStatus',
  'retryable',
  'maxAttempts',
  'delayMinutes',
  'failureStageId',
  'failureStatus',
  'countsAsNoContact',
  'requiresReason',
  'styleKey',
  'enabled',
]

/** Vrai si la règle s'écarte du défaut usine de la même issue. */
export function isCustomized(rule: CallOutcomeRule, defaults: CallOutcomeRule[] | undefined): boolean {
  const def = defaults?.find((d) => d.outcome === rule.outcome)
  if (!def) return false
  return COMPARED_FIELDS.some((field) => rule[field] !== def[field])
}

export function defaultRuleFor(
  outcome: string,
  defaults: CallOutcomeRule[] | undefined,
): CallOutcomeRule | null {
  return defaults?.find((d) => d.outcome === outcome) ?? null
}
