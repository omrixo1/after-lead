import { describe, expect, it } from 'vitest'

import type { WorkflowStage } from '@/lib/workflow-api'
import {
  defaultStageForStatus,
  hasStageChoice,
  resultingStage,
  visibleStagesForStatus,
} from './carrier-stage-logic'

function stage(partial: Partial<WorkflowStage> & { id: string }): WorkflowStage {
  return {
    name: partial.id,
    description: '',
    color: '#0284c7',
    globalStatus: 'SHIPPED',
    globalLabel: 'Expédiée',
    position: 10,
    enabled: true,
    isDefault: false,
    modeScope: null,
    group: 'shipping',
    activeInMode: true,
    orderCount: 0,
    teams: [],
    ...partial,
  }
}

const SHIPPED_DEFAULT = stage({ id: 'shipped', name: 'Expédiée', isDefault: true, position: 80 })
const SHIPPED_ALT = stage({ id: 'shipped-alt', name: 'Expédiée transporteur', position: 81 })
const SHIPPED_DISABLED = stage({
  id: 'shipped-off',
  name: 'Ancienne expédiée',
  position: 82,
  enabled: false,
})
const PAID_ONLY = stage({
  id: 'paid',
  name: 'Encaissement reçu',
  globalStatus: 'PAID',
  isDefault: true,
  position: 120,
})

const STAGES = [SHIPPED_ALT, SHIPPED_DISABLED, PAID_ONLY, SHIPPED_DEFAULT]

describe('carrier-stage-logic', () => {
  it('étapes visibles : filtre les désactivées et trie par position', () => {
    expect(visibleStagesForStatus(STAGES, 'SHIPPED').map((s) => s.id)).toEqual([
      'shipped',
      'shipped-alt',
    ])
  })

  it('étape par défaut : isDefault sinon première visible', () => {
    expect(defaultStageForStatus(STAGES, 'SHIPPED')?.name).toBe('Expédiée')
    expect(defaultStageForStatus(STAGES, 'PAID')?.name).toBe('Encaissement reçu')
    expect(defaultStageForStatus(STAGES, 'DELIVERED')).toBeNull()
  })

  it('étape résultante : explicite > héritée > défaut du statut', () => {
    expect(resultingStage(STAGES, 'SHIPPED', 'shipped-alt')?.name).toBe('Expédiée transporteur')
    expect(resultingStage(STAGES, 'SHIPPED', null, 'shipped-alt')?.name).toBe(
      'Expédiée transporteur',
    )
    expect(resultingStage(STAGES, 'SHIPPED', null)?.name).toBe('Expédiée')
    // Explicite pointant une étape désactivée : ignorée, repli sur le défaut.
    expect(resultingStage(STAGES, 'SHIPPED', 'shipped-off')?.name).toBe('Expédiée')
  })

  it('choix possible seulement avec 2+ étapes visibles', () => {
    expect(hasStageChoice(STAGES, 'SHIPPED')).toBe(true)
    expect(hasStageChoice(STAGES, 'PAID')).toBe(false)
    expect(hasStageChoice(STAGES, 'DELIVERED')).toBe(false)
  })
})
