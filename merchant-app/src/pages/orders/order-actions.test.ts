import { describe, expect, it } from 'vitest'

import { API_TO_UI_STATUS, UI_TO_API_STATUS } from '@/lib/orders-api'

import {
  bulkStatusForAction,
  getOrderActions,
  intersectOrderActions,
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

  it('packing: reprint; cancel_shipment manage only', () => {
    expect(ids('packing', 'OWNER')).toEqual(['reprint', 'view', 'cancel_shipment'])
    expect(ids('packing', 'AGENT')).toEqual(['reprint', 'view'])
  })

  it('ready: store pickup + reprint + add_manifest secondary', () => {
    const list = getOrderActions({ status: 'ready' }, 'AGENT')
    expect(list.map((a) => a.id)).toEqual([
      'mark_store_pickup',
      'reprint',
      'add_manifest',
      'view',
    ])
    expect(list.find((a) => a.id === 'add_manifest')?.primary).toBeFalsy()
  })

  it('shipped / delivering: view + identify only', () => {
    for (const status of ['shipped', 'delivering'] as OrderUiStatus[]) {
      expect(ids(status, 'OWNER')).toEqual(['view', 'identify'])
    }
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

  it('delete only for manual pre-ship manage', () => {
    expect(ids('pending', 'OWNER', { source: 'shopify' })).not.toContain('delete')
    expect(ids('pending', 'OWNER', { source: 'manual' })).toContain('delete')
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

describe('intersectOrderActions', () => {
  it('multi ready → store pickup + reprint + add_manifest + view', () => {
    const idsList = intersectOrderActions(
      [{ status: 'ready' }, { status: 'ready' }],
      'AGENT',
    ).map((a) => a.id)
    expect(idsList).toEqual(['mark_store_pickup', 'reprint', 'add_manifest', 'view'])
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
