import { describe, expect, it } from 'vitest'

import type { ActivityListItem } from '@/lib/activity-api'
import { ACTIVITY_I18N } from '@/lib/activity-messages'
import { activityEntityLabel, summarizeActivity } from '@/lib/activity-summary'
import { SCHEDULED_DELIVERY_I18N } from '@/lib/scheduled-delivery-messages'

const fr: Record<string, string> = { ...ACTIVITY_I18N.fr, ...SCHEDULED_DELIVERY_I18N.fr }
const t = (key: string, params?: Record<string, unknown>) =>
  (fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`))

const row = (over: Partial<ActivityListItem>): ActivityListItem => ({
  id: 'a1',
  occurredAt: '2026-12-06T13:00:00Z',
  actorType: 'USER',
  actorUserId: 'u1',
  actorName: 'Dali',
  actorRole: null,
  action: 'x',
  category: null,
  entityType: null,
  entityId: null,
  entityRef: null,
  entityLabel: null,
  summaryKey: null,
  summaryParams: null,
  description: '',
  source: null,
  result: 'SUCCESS',
  correlationId: null,
  requestId: null,
  hasChanges: false,
  ...over,
})

describe('activity journal sentences', () => {
  it('settings change: « Confirmer sans colis prêt : Désactivé → Activé »', () => {
    const r = row({
      action: 'settings.inventory.updated',
      summaryKey: 'activity.action.settings.inventory.updated',
      summaryParams: { fields: 'allowConfirmWithoutParcel' },
      changes: { allowConfirmWithoutParcel: { before: false, after: true } },
    })
    expect(summarizeActivity(r, t)).toBe('Confirmer sans colis prêt : Désactivé → Activé')
  })

  it('enum values get their label', () => {
    const r = row({
      action: 'settings.reservation_mode.changed',
      changes: { reservationMode: { before: 'SHELF', after: 'PARCEL_ONLY' } },
    })
    expect(summarizeActivity(r, t)).toBe('Mode de réservation : Unités en rayon → Colis prêts')
  })

  it('old rows without a summary key are translated from their action (lot.handed_over)', () => {
    const r = row({ action: 'lot.handed_over', description: 'lot.handed_over', entityType: 'ShipmentLot', entityId: 'cm1', entityLabel: 'MAN-20261202-001' })
    expect(summarizeActivity(r, t)).toBe('a remis le manifeste MAN-20261202-001 au livreur')
  })

  it('workspace switch reads as a sentence, and « Élément » is the workspace name', () => {
    const r = row({
      action: 'auth.workspace.switch',
      summaryKey: 'activity.action.auth.workspace.switch',
      summaryParams: { name: 'Vea', toTenantId: 't1' },
      description: 'switch workspace → Vea',
      entityType: 'Tenant',
      entityId: 't1',
      entityLabel: 'Vea',
    })
    expect(summarizeActivity(r, t)).toBe('est passé à l’espace de travail Vea')
    expect(activityEntityLabel(r)).toBe('Vea')
  })

  it('« livrer plus tard » date changes read as days, and a cleared date as « dès que possible »', () => {
    const moved = row({
      action: 'order.schedule.changed',
      summaryKey: 'activity.action.order.schedule.changed',
      summaryParams: { from: '2026-12-14', to: '2026-12-18' },
      entityRef: '#1064',
    })
    expect(summarizeActivity(moved, t)).toMatch(/^a changé la date de livraison de #1064 : 14 .+ → 18 .+$/)
    const cleared = row({
      action: 'order.schedule.changed',
      summaryKey: 'activity.action.order.schedule.changed',
      summaryParams: { from: '2026-12-14', to: '' },
      entityRef: '#1064',
    })
    expect(summarizeActivity(cleared, t)).toMatch(/→ dès que possible$/)
  })
})
