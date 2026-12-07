import { STAGE_STATUS_LABELS } from '@afterlead/shared'
import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { shipmentEventText } from '@/lib/shipment-events'
import { orderStatusText, stageLabel, workflowStatusKey } from '@/lib/stage-label'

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
    expect(stageLabel({ name: 'Reportée', globalStatus: 'POSTPONED' }, 'en', tEn)).toBe('To call back')
    // Same wording as the « Rappeler plus tard » confirm option: the stored default name shows « À rappeler ».
    expect(stageLabel({ name: 'Reportée', globalStatus: 'POSTPONED' }, 'fr', (key: MessageKey) => translate('fr', key))).toBe('À rappeler')
  })

  it('keeps custom names and applies overrides', () => {
    const tEn = (key: MessageKey) => translate('en', key)
    expect(stageLabel({ name: 'VIP', globalStatus: 'CONFIRMED' }, 'en', tEn)).toBe('VIP')
    expect(stageLabel({ name: 'VIP', globalStatus: 'CONFIRMED', nameI18n: { en: 'Priority' } }, 'en', tEn)).toBe('Priority')
  })

  it('translates the stored French default names of existing tenants', () => {
    const tEn = (key: MessageKey) => translate('en', key)
    const tAr = (key: MessageKey) => translate('ar', key)
    const stored: Array<[string, string, string]> = [
      ['En attente', 'PENDING', 'Pending'],
      ['Reportée', 'POSTPONED', 'To call back'],
      ['Confirmée', 'CONFIRMED', 'Confirmed'],
      ['Attente stock', 'AWAITING_STOCK', 'Awaiting stock'],
      ['En préparation', 'PACKING', 'Packing'],
      ['Prêt à expédier', 'READY_TO_SHIP', 'Ready to ship'],
      ['Expédiée', 'SHIPPED', 'Shipped'],
    ]
    for (const [name, globalStatus, en] of stored) {
      expect(stageLabel({ name, globalStatus }, 'en', tEn)).toBe(en)
      expect(stageLabel({ name, globalStatus }, 'ar', tAr)).toBe(translate('ar', `workflow.status.${globalStatus}` as MessageKey))
    }
  })

  it('translates order history and shipment timeline entries', () => {
    const tEn = (key: MessageKey, vars?: Record<string, string | number>) => translate('en', key, vars)
    expect(orderStatusText('SHIPPED', tEn, 'Expédiée')).toBe('Shipped')
    expect(orderStatusText('AWAITING_PAYMENT', tEn, 'Libellé serveur')).toBe('Libellé serveur')
    expect(shipmentEventText({ at: '', kind: 'manifest', code: 'M-12', status: 'OPEN', label: 'x', detail: 'OPEN' }, tEn)).toEqual({
      label: 'Added to manifest #M-12',
      detail: translate('en', 'shippingUi.manifestStatus.OPEN'),
    })
    expect(shipmentEventText({ at: '', kind: 'status', status: 'DELIVERED', label: 'Livrée', detail: null }, tEn).label).toBe('Delivered')
    expect(shipmentEventText({ at: '', kind: 'carrier_event', label: 'Colis livré', detail: 'delivered' }, tEn)).toEqual({
      label: 'Colis livré',
      detail: 'delivered',
    })
    expect(shipmentEventText({ at: '', label: 'Étiquette imprimée' }, tEn).label).toBe('Étiquette imprimée')
  })

  it('has no key for unknown statuses', () => {
    expect(workflowStatusKey('AWAITING_PAYMENT')).toBeNull()
    expect(workflowStatusKey(null)).toBeNull()
  })
})
