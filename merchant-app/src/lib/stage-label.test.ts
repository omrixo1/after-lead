import { STAGE_STATUS_LABELS } from '@afterlead/shared'
import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { stageLabel, workflowStatusKey } from '@/lib/stage-label'

describe('stage labels', () => {
  it('shared status labels match workflow.status.* in FR / EN / AR', () => {
    for (const [status, labels] of Object.entries(STAGE_STATUS_LABELS)) {
      const key = `workflow.status.${status}` as MessageKey
      expect(translate('fr', key)).toBe(labels.fr)
      expect(translate('en', key)).toBe(labels.en)
      expect(translate('ar', key)).toBe(labels.ar)
    }
  })

  it('renders an un-renamed stage in the user language', () => {
    const tEn = (key: MessageKey) => translate('en', key)
    expect(stageLabel({ name: 'Attente stock', globalStatus: 'AWAITING_STOCK' }, 'en', tEn)).toBe('Awaiting stock')
    expect(stageLabel({ name: 'Reportée', globalStatus: 'POSTPONED' }, 'en', tEn)).toBe('Postponed')
  })

  it('keeps custom names and applies overrides', () => {
    const tEn = (key: MessageKey) => translate('en', key)
    expect(stageLabel({ name: 'VIP', globalStatus: 'CONFIRMED' }, 'en', tEn)).toBe('VIP')
    expect(stageLabel({ name: 'VIP', globalStatus: 'CONFIRMED', nameI18n: { en: 'Priority' } }, 'en', tEn)).toBe('Priority')
  })

  it('has no key for unknown statuses', () => {
    expect(workflowStatusKey('AWAITING_PAYMENT')).toBeNull()
    expect(workflowStatusKey(null)).toBeNull()
  })
})
