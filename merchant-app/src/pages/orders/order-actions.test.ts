import { describe, expect, it } from 'vitest'

import { API_TO_UI_STATUS, UI_TO_API_STATUS } from '@/lib/orders-api'

import {
  bulkStatusForAction,
  getOrderActions,
  intersectOrderActions,
  openManifestIdOf,
  type OrderActionContext,
  type OrderActionId,
  type OrderUiStatus,
} from './order-actions'

function ids(
  status: OrderUiStatus,
  role: 'OWNER' | 'TENANT_ADMIN' | 'AGENT',
  extra?: Partial<OrderActionContext>,
): OrderActionId[] {
  return getOrderActions({ status, phone: '22100187', ...extra }, role).map((a) => a.id)
}

describe('getOrderActions', () => {
  it('pending OWNER: confirm primary + postpone secondary + cancel in more', () => {
    const list = getOrderActions(
      { status: 'pending', phone: '22100187', source: 'manual' },
      'OWNER',
    )
    expect(list.map((a) => a.id)).toEqual([
      'confirm',
      'postpone',
      'open_call_queue',
      'mark_unreachable',
      'call',
      'whatsapp',
      'view',
      'cancel',
      'delete',
    ])
    expect(list.find((a) => a.id === 'confirm')?.primary).toBe(true)
    expect(list.find((a) => a.id === 'open_call_queue')?.primary).toBeFalsy()
    expect(list.find((a) => a.id === 'cancel')?.destructive).toBe(true)
    expect(list.find((a) => a.id === 'cancel')?.label).toBe('Annuler la commande')
    expect(list.find((a) => a.id === 'delete')?.label).toBe('Supprimer la commande')
  })

  it('pending AGENT: no delete', () => {
    expect(ids('pending', 'AGENT', { source: 'manual' })).not.toContain('delete')
  })

  it('stock: send_packing + warehouse + cancel (comme Confirmée, sans retrait)', () => {
    expect(ids('stock', 'OWNER')).toEqual([
      'send_packing',
      'change_warehouse',
      'view',
      'cancel',
    ])
    expect(ids('stock', 'AGENT')).toEqual(['send_packing', 'view', 'cancel'])
    expect(ids('stock', 'OWNER')).not.toContain('confirm')
  })

  it('confirmed: send_packing primary; warehouse manage only', () => {
    expect(ids('confirmed', 'OWNER')).toEqual([
      'send_packing',
      'mark_store_pickup',
      'change_warehouse',
      'view',
      'cancel',
    ])
    expect(ids('confirmed', 'AGENT')).toEqual(['send_packing', 'mark_store_pickup', 'view', 'cancel'])
  })

  it('« livrer plus tard » held order: nothing to print, ship or prepare before its release day', () => {
    expect(ids('confirmed', 'AGENT', { scheduleHeld: true })).toEqual(['mark_store_pickup', 'view', 'cancel'])
    expect(ids('confirmed', 'AGENT', { reservationMode: 'PARCEL_ONLY', scheduleHeld: true })).toEqual([
      'mark_store_pickup',
      'change_carrier',
      'view',
      'cancel',
    ])
  })

  it('parcel mode: stock is view-only; confirmed/packing open Expédier (never pack an order)', () => {
    expect(ids('stock', 'OWNER', { reservationMode: 'PARCEL_ONLY', source: 'manual' })).toEqual([
      'view',
    ])
    expect(ids('confirmed', 'AGENT', { reservationMode: 'PARCEL_ONLY' })).toEqual([
      'open_ship',
      'mark_store_pickup',
      'reprint',
      'change_carrier',
      'view',
      'cancel',
    ])
    expect(ids('packing', 'AGENT', { reservationMode: 'PARCEL_ONLY', packStation: true })).toEqual([
      'open_ship',
      'reprint',
      'view',
    ])
    expect(ids('parcel', 'AGENT', { reservationMode: 'PARCEL_ONLY', source: 'manual' })).toEqual([
      'view_pack_demand',
      'postpone',
      'view',
      'cancel',
    ])
    // Manifests come from the scan send: a ready order with no manifest has no manual « add to manifest ».
    expect(
      getOrderActions({ status: 'ready', reservationMode: 'PARCEL_ONLY' }, 'AGENT').some(
        (a) => a.id === 'add_manifest',
      ),
    ).toBe(false)
  })

  it('exactly one primary next step in parcel mode', () => {
    const cases: Array<[OrderUiStatus, OrderActionId]> = [
      ['parcel', 'view_pack_demand'],
      ['confirmed', 'open_ship'],
      ['packing', 'open_ship'],
    ]
    for (const [status, expected] of cases) {
      const primaries = getOrderActions(
        { status, reservationMode: 'PARCEL_ONLY' },
        'OWNER',
      ).filter((a) => a.primary && !a.destructive)
      expect(primaries.map((a) => a.id)).toEqual([expected])
    }
  })

  it('packing: pack next step primary; reprint; cancel_shipment manage only', () => {
    expect(ids('packing', 'OWNER')).toEqual(['mark_packed', 'reprint', 'view', 'cancel_shipment'])
    expect(ids('packing', 'AGENT')).toEqual(['mark_packed', 'reprint', 'view'])
    expect(ids('packing', 'AGENT', { packStation: true })).toEqual(['start_pack', 'reprint', 'view'])
  })

  it('ready without a manifest: no manual add_manifest (store pickup + reprint only)', () => {
    const list = getOrderActions({ status: 'ready' }, 'AGENT')
    expect(list.map((a) => a.id)).toEqual(['mark_store_pickup', 'reprint', 'view'])
  })

  it('ready in an open manifest: pickup validation lives on the Manifestes screen, not here', () => {
    expect(ids('ready', 'AGENT', { openManifestId: 'm1' })).toEqual(['mark_store_pickup', 'reprint', 'view'])
  })

  it('exactly one primary next step per flow status', () => {
    const cases: Array<[OrderUiStatus, Partial<OrderActionContext>, OrderActionId]> = [
      ['confirmed', {}, 'send_packing'],
      ['packing', { packStation: true }, 'start_pack'],
    ]
    for (const [status, extra, expected] of cases) {
      const primaries = getOrderActions({ status, ...extra }, 'OWNER').filter(
        (a) => a.primary && !a.destructive,
      )
      expect(primaries.map((a) => a.id)).toEqual([expected])
    }
  })

  it('openManifestIdOf: only manifests still waiting for pickup', () => {
    expect(openManifestIdOf({ id: 'm1', status: 'OPEN' })).toBe('m1')
    expect(openManifestIdOf({ id: 'm1', status: 'CLOSED' })).toBe('m1')
    expect(openManifestIdOf({ id: 'm1', status: 'VALIDATED' })).toBeNull()
    expect(openManifestIdOf(null)).toBeNull()
  })

  it('shipped / delivering: view + identify only', () => {
    for (const status of ['shipped', 'delivering'] as OrderUiStatus[]) {
      expect(ids(status, 'OWNER')).toEqual(['view', 'identify'])
    }
  })

  it('Intigo 2xxx shipped: cancel is available; 4xxx is not', () => {
    expect(
      ids('shipped', 'OWNER', {
        carrierKey: 'intigo',
        trackingNumber: 'NID-1',
        carrierStatusRaw: '2004',
      }),
    ).toContain('cancel')
    expect(
      ids('delivering', 'OWNER', {
        carrierKey: 'intigo',
        trackingNumber: 'NID-1',
        carrierStatusRaw: '4000',
      }),
    ).not.toContain('cancel')
  })

  it('delivered: retour ou échange', () => {
    expect(ids('delivered', 'AGENT')).toEqual([
      'request_return',
      'request_exchange',
      'view',
      'identify',
    ])
    expect(ids('exchangeRequested', 'AGENT')).toContain('accept_exchange')
    expect(ids('storePickup', 'AGENT')).toContain('mark_delivered')
    expect(ids('returnQc', 'AGENT')).toContain('receive_return')
  })

  it('deliveryFailed: open_delivery_retry', () => {
    expect(ids('deliveryFailed', 'AGENT')).toEqual([
      'open_delivery_retry',
      'call',
      'whatsapp',
      'view',
    ])
  })

  it('returnPending: receive_return', () => {
    expect(ids('returnPending', 'AGENT')).toEqual(['receive_return', 'view'])
  })

  it('cancelled / unreachable: reactivate manage only', () => {
    expect(ids('cancelled', 'OWNER')).toEqual(['reactivate', 'view'])
    expect(ids('cancelled', 'AGENT')).toEqual(['view'])
    expect(ids('unreachable', 'TENANT_ADMIN')).toEqual(['reactivate', 'view'])
    expect(ids('unreachable', 'AGENT')).toEqual(['view'])
  })

  it('delete only for manual never-confirmed manage', () => {
    expect(ids('pending', 'OWNER', { source: 'shopify' })).not.toContain('delete')
    expect(ids('pending', 'OWNER', { source: 'manual' })).toContain('delete')
    expect(ids('pending', 'OWNER', { source: 'manual', confirmedAt: '2026-01-01' })).not.toContain(
      'delete',
    )
    expect(ids('confirmed', 'OWNER', { source: 'manual' })).not.toContain('delete')
    expect(
      ids('shipped', 'OWNER', { source: 'manual', shipmentSyncedAt: '2026-01-01' }),
    ).not.toContain('delete')
    expect(
      ids('confirmed', 'OWNER', { source: 'manual', shipmentSyncedAt: '2026-01-01' }),
    ).not.toContain('delete')
  })

  it('never exposes fulfillment / awaiting_stock as toStatus', () => {
    const statuses: OrderUiStatus[] = [
      'pending',
      'confirmed',
      'stock',
      'packing',
      'ready',
      'shipped',
      'cancelled',
    ]
    for (const status of statuses) {
      for (const role of ['OWNER', 'AGENT'] as const) {
        for (const a of getOrderActions({ status }, role)) {
          expect(a.toStatus).not.toBe('PACKING')
          expect(a.toStatus).not.toBe('READY_TO_SHIP')
          expect(a.toStatus).not.toBe('SHIPPED')
          expect(a.toStatus).not.toBe('AWAITING_STOCK')
        }
      }
    }
  })
})

describe('Bloquées unblock actions', () => {
  const blocked = {
    status: 'confirmed' as const,
    releaseBlocked: true,
    canPickTemplate: true,
    canShelfRelease: true,
    canShippingUnblock: true,
  }

  it('missing pack format: pick, create, shelf — not Débloquer', () => {
    expect(ids('confirmed', 'OWNER', { ...blocked, blockReasons: ['no_template'], blockVariantId: 'v1' })).toEqual(
      expect.arrayContaining(['pick_pack_template', 'create_pack_template', 'shelf_release']),
    )
    expect(ids('confirmed', 'OWNER', { ...blocked, blockReasons: ['no_template'] })).not.toContain('unblock_order')
  })

  it('carrier failure: Renvoyer à Intigo', () => {
    expect(ids('confirmed', 'OWNER', { ...blocked, blockReasons: ['carrier'] })).toContain('retry_intigo')
  })

  it('Débloquer only when no blocking reason is left', () => {
    expect(ids('confirmed', 'OWNER', { ...blocked, blockReasons: [] })).toContain('unblock_order')
  })

  it('agents never see unblock actions', () => {
    const list = ids('confirmed', 'AGENT', { ...blocked, blockReasons: ['no_template', 'carrier'] })
    expect(list).not.toContain('pick_pack_template')
    expect(list).not.toContain('retry_intigo')
    expect(list).not.toContain('unblock_order')
  })

  it('hides inventory actions without the matching permission', () => {
    expect(
      ids('confirmed', 'OWNER', {
        ...blocked,
        canPickTemplate: false,
        canShelfRelease: true,
        blockReasons: ['no_template'],
      }),
    ).toEqual(expect.arrayContaining(['shelf_release']))
    expect(
      ids('confirmed', 'OWNER', {
        ...blocked,
        canPickTemplate: false,
        canShelfRelease: true,
        blockReasons: ['no_template'],
      }),
    ).not.toContain('pick_pack_template')
  })

  it('bulk pick/create only when selected rows share the blocked variant', () => {
    const same = intersectOrderActions(
      [
        { ...blocked, blockReasons: ['no_template'], blockVariantId: 'v1' },
        { ...blocked, blockReasons: ['no_template'], blockVariantId: 'v1' },
      ],
      'OWNER',
    ).map((a) => a.id)
    expect(same).toContain('pick_pack_template')
    const mixed = intersectOrderActions(
      [
        { ...blocked, blockReasons: ['no_template'], blockVariantId: 'v1' },
        { ...blocked, blockReasons: ['no_template'], blockVariantId: 'v2' },
      ],
      'OWNER',
    ).map((a) => a.id)
    expect(mixed).not.toContain('pick_pack_template')
    expect(mixed).toContain('shelf_release')
  })
})

describe('intersectOrderActions', () => {
  it('multi ready → store pickup + reprint + view', () => {
    const idsList = intersectOrderActions(
      [{ status: 'ready' }, { status: 'ready' }],
      'AGENT',
    ).map((a) => a.id)
    expect(idsList).toEqual(['mark_store_pickup', 'reprint', 'view'])
  })

  it('mix pending + shipped → empty or view only if shared', () => {
    const idsList = intersectOrderActions(
      [{ status: 'pending', phone: '1' }, { status: 'shipped' }],
      'OWNER',
    ).map((a) => a.id)
    expect(idsList).toEqual(['view'])
  })
})

describe('bulkStatusForAction', () => {
  const maps = { apiToUi: API_TO_UI_STATUS, uiToApi: UI_TO_API_STATUS }

  it('maps prompt-free status actions to their API status', () => {
    expect(bulkStatusForAction({ id: 'confirm' }, maps)).toBe('CONFIRMED')
    expect(bulkStatusForAction({ id: 'mark_unreachable' }, maps)).toBe('UNREACHABLE')
    expect(bulkStatusForAction({ id: 'reactivate' }, maps)).toBe('PENDING')
    expect(bulkStatusForAction({ id: 'mark_store_pickup', toStatus: 'STORE_PICKUP' }, maps)).toBe('STORE_PICKUP')
  })

  it('keeps per-order flows (prompts, dialogs, shipping) out of the bulk endpoint', () => {
    expect(bulkStatusForAction({ id: 'postpone', toStatus: 'POSTPONED' }, maps)).toBeNull()
    expect(bulkStatusForAction({ id: 'cancel', toStatus: 'CANCELLED' }, maps)).toBeNull()
    expect(bulkStatusForAction({ id: 'send_packing' }, maps)).toBeNull()
    expect(bulkStatusForAction({ id: 'receive_return', toStatus: 'RETURNED' }, maps)).toBeNull()
    expect(bulkStatusForAction({ id: 'view' }, maps)).toBeNull()
  })

  it('never sends COD collection or return receipt in bulk', () => {
    expect(bulkStatusForAction({ id: 'mark_delivered', toStatus: 'PAID' }, maps)).toBeNull()
    expect(bulkStatusForAction({ id: 'start_return', toStatus: 'RETURNED' }, maps)).toBeNull()
  })
})
