import { describe, expect, it } from 'vitest'

import type { CallOutcomeRule } from '@/lib/confirmation-api'
import type { WorkflowStage } from '@/lib/workflow-api'
import {
  formatDelay,
  isCustomized,
  outcomeSentence,
} from './outcome-rules-logic'

/** Gabarits FR (miroir de lib/i18n) injectés comme traducteur de test. */
const FR: Record<string, string> = {
  'settings.outcomes.sentence.stage': '→ {stage}',
  'settings.outcomes.sentence.current': '→ reste dans l’étape',
  'settings.outcomes.sentence.callbackIn': 'rappel dans {delay}',
  'settings.outcomes.sentence.newCallIn': 'nouvel appel dans {delay}',
  'settings.outcomes.sentence.attempts': '{count} tentatives max',
  'settings.outcomes.sentence.then': 'puis → {stage}',
  'settings.outcomes.sentence.tooManyRecalls': 'trop de reports',
  'settings.outcomes.sentence.countsNoAnswer': 'compte comme sans réponse',
  'settings.outcomes.delay.min': '{count} min',
  'settings.outcomes.delay.hour': '{count} h',
  'settings.outcomes.delay.hourMin': '{hours} h {minutes}',
}
const t = (key: string, vars?: Record<string, string | number>) => {
  let out = FR[key] ?? key
  for (const [k, v] of Object.entries(vars ?? {})) out = out.replace(`{${k}}`, String(v))
  return out
}

const stage = (id: string, name: string, status: string, isDefault = false): WorkflowStage => ({
  id,
  name,
  description: '',
  color: '',
  globalStatus: status as WorkflowStage['globalStatus'],
  globalLabel: name,
  position: 0,
  enabled: true,
  isDefault,
  modeScope: null,
  group: 'other',
  activeInMode: true,
  orderCount: 0,
  teams: [],
})
const stages: WorkflowStage[] = [
  stage('st-new', 'Nouvelle', 'PENDING', true),
  stage('st-confirmed', 'Confirmée', 'CONFIRMED', true),
  stage('st-postponed', 'Reportée', 'POSTPONED', true),
  stage('st-unreachable', 'Injoignable', 'UNREACHABLE', true),
  stage('st-cancelled', 'Annulée', 'CANCELLED', true),
]
const statusLabels: Record<string, string> = {}

function rule(partial: Partial<CallOutcomeRule>): CallOutcomeRule {
  return {
    outcome: 'recall',
    label: 'Rappeler',
    targetStageId: null,
    targetStatus: 'POSTPONED',
    retryable: true,
    maxAttempts: 5,
    delayMinutes: 60,
    failureStageId: null,
    failureStatus: 'CANCELLED',
    countsAsNoContact: false,
    requiresReason: false,
    ...partial,
  }
}

describe('outcomeSentence — phrases conformes à la configuration', () => {
  it('issue finale : simple flèche vers l’étape par défaut du statut', () => {
    expect(
      outcomeSentence(
        rule({ outcome: 'confirmed', retryable: false, targetStatus: 'CONFIRMED' }),
        stages,
        statusLabels,
        t,
      ),
    ).toBe('→ Confirmée')
  })

  it('Rappeler : Reportée · rappel dans 1 h · tentatives, puis Annulée (trop de reports)', () => {
    expect(outcomeSentence(rule({ maxAttempts: 4 }), stages, statusLabels, t)).toBe(
      '→ Reportée · rappel dans 1 h · 4 tentatives max, puis → Annulée (trop de reports)',
    )
  })

  it('Ne répond pas : reste dans l’étape · nouvel appel · Injoignable · sans réponse', () => {
    expect(
      outcomeSentence(
        rule({
          outcome: 'no_answer',
          targetStatus: null,
          failureStatus: 'UNREACHABLE',
          countsAsNoContact: true,
          maxAttempts: 4,
        }),
        stages,
        statusLabels,
        t,
      ),
    ).toBe(
      '→ reste dans l’étape · nouvel appel dans 1 h · 4 tentatives max, puis → Injoignable · compte comme sans réponse',
    )
  })

  it('étape explicitement choisie : son nom prime sur le défaut du statut', () => {
    expect(
      outcomeSentence(
        rule({ outcome: 'confirmed', retryable: false, targetStageId: 'st-postponed', targetStatus: 'POSTPONED' }),
        stages,
        statusLabels,
        t,
      ),
    ).toBe('→ Reportée')
  })
})

describe('formatDelay', () => {
  it('formate min / h / h+min', () => {
    expect(formatDelay(30, t)).toBe('30 min')
    expect(formatDelay(60, t)).toBe('1 h')
    expect(formatDelay(90, t)).toBe('1 h 30')
    expect(formatDelay(120, t)).toBe('2 h')
  })
})

describe('isCustomized', () => {
  const defaults = [rule({})]
  it('faux pour le défaut, vrai dès qu’un champ s’écarte', () => {
    expect(isCustomized(rule({}), defaults)).toBe(false)
    expect(isCustomized(rule({ delayMinutes: 30 }), defaults)).toBe(true)
    expect(isCustomized(rule({ failureStageId: 'st-cancelled' }), defaults)).toBe(true)
  })
})
