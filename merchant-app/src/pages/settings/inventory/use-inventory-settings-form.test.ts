import { describe, expect, it } from 'vitest'

import { changedInventoryFields, type InventoryDraft } from './use-inventory-settings-form'

const base: InventoryDraft = {
  allowConfirmUnmapped: false,
  lowStockNotify: true,
  defaultReorderPoint: 0,
  qcAlertHours: 48,
  channelInventoryLocationId: null,
  warehouseSelectionMode: 'DEFAULT',
  wmsEnabled: true,
  wmsPackVerify: false,
  wmsWavePicking: false,
  wmsIssueRule: 'FIFO',
  reservationMode: 'PARCEL_ONLY',
  allowConfirmWithoutParcel: false,
}

describe('changedInventoryFields', () => {
  it('sends nothing when nothing changed (a stale draft cannot overwrite wmsEnabled)', () => {
    expect(changedInventoryFields({ wmsEnabled: base.wmsEnabled, qcAlertHours: 48 }, base, base)).toEqual({})
  })

  it('sends only the edited field, never the untouched wmsEnabled', () => {
    const draft = { ...base, qcAlertHours: 72 }
    const full = { wmsEnabled: draft.wmsEnabled, qcAlertHours: 72, lowStockNotify: draft.lowStockNotify }
    expect(changedInventoryFields(full, draft, base)).toEqual({ qcAlertHours: 72 })
  })

  it('sends wmsEnabled only when the user toggled it', () => {
    const draft = { ...base, wmsEnabled: false }
    expect(changedInventoryFields({ wmsEnabled: false }, draft, base)).toEqual({ wmsEnabled: false })
  })

  it('« Confirmer sans colis prêt » is sent only when toggled, and nothing else rides along', () => {
    const draft = { ...base, allowConfirmWithoutParcel: true }
    const full = { wmsEnabled: draft.wmsEnabled, allowConfirmWithoutParcel: draft.allowConfirmWithoutParcel }
    expect(changedInventoryFields(full, draft, base)).toEqual({ allowConfirmWithoutParcel: true })
    expect(changedInventoryFields(full, base, base)).toEqual({})
  })
})
