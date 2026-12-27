// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    locale: 'fr',
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
  }),
}))

import { CancelOrderDialog, type CancelOrderTarget } from './CancelOrderDialog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const one: CancelOrderTarget = {
  id: '1001',
  internalId: 'ord_1',
  customer: 'Amira',
  status: 'confirmed',
  products: [{ name: 'Gélules', qty: 1 }],
}

const two: CancelOrderTarget = {
  id: '1002',
  internalId: 'ord_2',
  customer: 'Sami',
  status: 'pending',
  products: [{ name: 'Sérum', qty: 2 }],
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function render(orders: CancelOrderTarget[], onConfirm = vi.fn()) {
  act(() => {
    root.render(
      <CancelOrderDialog open orders={orders} onOpenChange={() => undefined} onConfirm={onConfirm} />,
    )
  })
  return onConfirm
}

async function pickReason(code: string) {
  const trigger = document.querySelector('[data-testid="cancel-reason"]') as HTMLElement
  await act(async () => {
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    trigger.click()
  })
  const option = [...document.querySelectorAll('[role="option"]')].find((el) =>
    (el.textContent ?? '').includes(
      code === 'CUSTOMER' ? 'ordersUi.cancelReason.customer' : code,
    ),
  ) as HTMLElement | undefined
  expect(option).toBeTruthy()
  await act(async () => {
    option!.click()
  })
}

describe('CancelOrderDialog', () => {
  it('requires a reason, then cancels with that reason', async () => {
    const onConfirm = render([one])
    expect(document.body.textContent).toContain('ordersUi.cancelTitle|id=1001')
    expect(document.body.textContent).toContain('ordersUi.cancelStockReleased')
    expect(document.body.textContent).toContain('1× Gélules')

    const confirmBtn = [...document.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('orderActions.cancel'),
    ) as HTMLButtonElement
    await act(async () => confirmBtn.click())
    expect(onConfirm).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('ordersUi.cancelReasonRequired')

    await pickReason('CUSTOMER')
    await act(async () => confirmBtn.click())
    expect(onConfirm).toHaveBeenCalledWith({ reason: 'CUSTOMER', cancelShipmentIds: [] })
  })

  it('lists every selected order in the bulk summary', () => {
    render([one, two])
    const summary = document.querySelector('[data-testid="cancel-bulk-summary"]')
    expect(summary).not.toBeNull()
    expect(summary?.textContent).toContain('ordersUi.cancelSummary|id=1001,customer=Amira')
    expect(summary?.textContent).toContain('ordersUi.cancelSummary|id=1002,customer=Sami')
    expect(document.body.textContent).toContain('ordersUi.cancelManyTitle|count=2')
  })

  it('shows the scan-lock warning inline', () => {
    render([{ ...one, scanLock: { by: 'Dali' } }])
    expect(document.body.textContent).toContain('ordersUi.cancelScanLock')
  })

  it('shows the Intigo warehouse return outcome and confirm-return label', () => {
    render([
      {
        ...one,
        status: 'shipped',
        trackingNumber: 'NID-1',
        carrierKey: 'intigo',
        carrierStatusRaw: '2004',
      },
    ])
    expect(document.body.textContent).toContain('ordersUi.cancelIntigoWarehouse')
    expect(document.body.textContent).toContain('orders.intigo.cancelConfirmReturn')
    expect(document.body.textContent).not.toContain('ordersUi.cancelAtCarrier')
  })
})
