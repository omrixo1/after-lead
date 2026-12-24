// @vitest-environment happy-dom
import { act, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'

import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { toAddressValue } from '@/components/address/address-model'

import { confirmStatusOptions, DecisionPanel } from './ConfirmationQueuePage'
import type { ConfirmStatusTarget } from '@/lib/confirmation-api'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type ChipPanel = 'none' | 'cancel' | 'schedule'

const order = {
  id: 'o-schedule',
  externalNumber: '1001',
  phone: '20 111 222',
  phoneE164: '+21620111222',
  customerName: 'Test',
  shippingAddress: 'Rue 1',
  shippingGov: 'Tunis',
  shippingCity: 'La Marsa',
  lines: [
    { title: 'Wax', variantTitle: null, quantity: 1, unitPrice: 10, imageUrl: null, lineTotal: 10 },
  ],
  attemptCount: 0,
  maxAttempts: 5,
  recallTask: false,
  attempts: [],
  history: { count: 0, returnRate: 0, highRisk: false, items: [] },
} as unknown as ConfirmationOrderCard

function Harness({
  parcelMode,
  startMenuOpen = false,
  willAwaitStock = false,
  confirmAwaitsStock = false,
  onOutcome,
}: {
  parcelMode: boolean
  startMenuOpen?: boolean
  willAwaitStock?: boolean
  confirmAwaitsStock?: boolean
  onOutcome?: (outcome: string, extra?: { confirmStatus?: ConfirmStatusTarget }) => void
}) {
  const [chipPanel, setChipPanel] = useState<ChipPanel>('none')
  const [statusMenuOpen, setStatusMenuOpen] = useState(startMenuOpen)
  const scheduleAfterMenuRef = useRef(false)
  const onStatusMenuChange = (open: boolean) => {
    setStatusMenuOpen(open)
    if (!open && scheduleAfterMenuRef.current) {
      scheduleAfterMenuRef.current = false
      queueMicrotask(() => setChipPanel('schedule'))
    }
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!statusMenuOpen || busyIf()) return
      if (!/^[0-9]$/.test(e.key)) return
      e.preventDefault()
      const n = Number(e.key)
      const opt = confirmStatusOptions({
        parcelMode,
        confirmAwaitsStock,
        stockShort: willAwaitStock && !parcelMode,
      })[n - 1]
      if (opt?.id === 'SCHEDULED') {
        scheduleAfterMenuRef.current = true
        onStatusMenuChange(false)
      }
    }
    function busyIf() {
      return false
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [statusMenuOpen, parcelMode, confirmAwaitsStock, willAwaitStock])
  return (
    <DecisionPanel
      order={order}
      busy={false}
      active
      copied={false}
      willAwaitStock={willAwaitStock}
      confirmAwaitsStock={confirmAwaitsStock}
      emptyOrder={false}
      zoneMissing={false}
      outOfZone={null}
      onChangeCarrier={() => undefined}
      address={toAddressValue(order)}
      parcelMode={parcelMode}
      parcelBlock={null}
      chipPanel={chipPanel}
      onChipPanelChange={setChipPanel}
      recallMenuOpen={false}
      onRecallMenuChange={() => undefined}
      workHours={null}
      statusMenuOpen={statusMenuOpen}
      onStatusMenuChange={onStatusMenuChange}
      onRequestSchedulePanel={() => {
        scheduleAfterMenuRef.current = true
      }}
      recallCustom={false}
      onRecallCustomChange={() => undefined}
      customCallback=""
      onCustomCallbackChange={() => undefined}
      onOutcome={(outcome, extra) => onOutcome?.(outcome, extra)}
      onRecallOutcome={() => undefined}
      onRecallChip={() => undefined}
      onEdit={() => undefined}
      onCopyPhone={() => undefined}
      attemptCount={0}
      maxAttempts={5}
      onCompleteAddress={() => undefined}
    />
  )
}

let mounted: Root | null = null

function renderHarness(
  parcelMode = true,
  startMenuOpen = false,
  stock?: {
    willAwaitStock?: boolean
    confirmAwaitsStock?: boolean
    onOutcome?: (outcome: string, extra?: { confirmStatus?: ConfirmStatusTarget }) => void
  },
) {
  if (mounted) {
    act(() => mounted?.unmount())
    mounted = null
  }
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  mounted = createRoot(host)
  act(() => {
    mounted!.render(
      <Harness
        parcelMode={parcelMode}
        startMenuOpen={startMenuOpen}
        willAwaitStock={stock?.willAwaitStock}
        confirmAwaitsStock={stock?.confirmAwaitsStock}
        onOutcome={stock?.onOutcome}
      />,
    )
  })
}

function menuRows() {
  return [...document.querySelectorAll<HTMLElement>('[data-testid^="confirm-status-"]')]
}

function assertUniqueImmediateStatuses(rows: HTMLElement[]) {
  const immediate = rows
    .filter((row) => row.dataset.testid !== 'confirm-status-SCHEDULED')
    .map((row) => row.dataset.confirmStatus)
  expect(immediate.every(Boolean)).toBe(true)
  expect(new Set(immediate).size).toBe(immediate.length)
}

async function flushMicrotasks() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

afterEach(() => {
  if (mounted) {
    act(() => mounted?.unmount())
    mounted = null
  }
  document.body.innerHTML = ''
})

describe('DecisionPanel outcome picker', () => {
  it('shows 12 enabled tiles, shortcuts 1–9, and no Skip', () => {
    renderHarness(true, false)
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-outcome]')]
    expect(tiles.map((el) => el.dataset.outcome)).toEqual([
      'no_answer',
      'busy',
      'phone_off',
      'fake_number',
      'duplicate',
      'disqualified',
      'do_not_call',
      'recall',
      'hesitant',
      'cancelled',
      'price_refuse',
      'other',
    ])
    expect(tiles).toHaveLength(12)
    expect(tiles.slice(0, 9).map((el) => el.dataset.shortcut)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ])
    expect(document.body.textContent).not.toMatch(/Passer|Skip/)
    expect(document.querySelector('[data-outcome="rejected"]')).toBeNull()
    expect(document.querySelector('[data-outcome="out_of_zone"]')).toBeNull()
    expect(document.querySelector('[data-outcome="product_unavailable"]')).toBeNull()
    expect(document.querySelector('[data-outcome="delivery_refuse"]')).toBeNull()
    expect(document.querySelector('input[type="search"]')).toBeNull()
    expect(document.querySelector('[data-outcome="do_not_call"]')?.getAttribute('data-solid')).toBeNull()
    expect(document.querySelector('[data-outcome="no_answer"] .outcome-badge')).not.toBeNull()
    expect(document.querySelector('[data-outcome="no_answer"]')?.className).toContain('outcome-tile')
    expect(document.querySelector('[data-outcome="no_answer"]')?.className).toContain('h-[50px]')
    expect(document.querySelector('[data-outcome="no_answer"] .outcome-hint')).toBeNull()
    expect(document.querySelector('[data-outcome="no_answer"]')?.textContent).toMatch(/Sans réponse|No answer|بلا رد/)
    expect(document.querySelector('[data-outcome="no_answer"]')?.getAttribute('data-hint')).toMatch(/Relance dans|Retry in|إعادة خلال/)
    expect(document.querySelector('[data-outcome="fake_number"]')?.textContent).toMatch(/Mauvais n°|Wrong number|رقم خاطئ/)
    expect(document.querySelector('[data-outcome="do_not_call"]')?.textContent).toMatch(/Liste noire|Do not call|القائمة السوداء/)
    expect(document.querySelector('[data-outcome="cancelled"]')?.getAttribute('data-hint')).toMatch(/Motif requis|Reason required|السبب مطلوب/)
    expect(document.querySelector('[data-testid="confirm-outcome"]')?.className).toContain('h-12')
    expect(document.querySelector('[data-testid="confirmation-edit"]')?.className).toContain('h-[44px]')
    expect(document.querySelector('[data-testid="call-history"]')).toBeNull()
    expect(document.querySelector('[data-testid="confirmation-edit"]')).not.toBeNull()
  })
})

describe('DecisionPanel confirm menu', () => {
  it('stock sufficient: Confirmer, livrer plus tard, rappeler — no attente stock', () => {
    renderHarness(false, true, { willAwaitStock: false, confirmAwaitsStock: false })
    const rows = menuRows()
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      'confirm-status-CONFIRMED',
      'confirm-status-SCHEDULED',
      'confirm-status-POSTPONED',
    ])
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Confirmer|Confirm|تأكيد/),
      expect.stringMatching(/livrer plus tard|deliver later|التسليم لاحق/),
      expect.stringMatching(/Rappeler plus tard|Call back later|إعادة الاتصال/),
    ])
    expect(rows[0]?.textContent).not.toMatch(/attente stock|awaiting stock|انتظار المخزون/)
    expect(document.body.textContent).not.toMatch(/Défaut|Default|افتراضي/)
    expect(rows.map((row) => row.textContent?.[0])).toEqual(['1', '2', '3'])
    assertUniqueImmediateStatuses(rows)
    expect(document.querySelector('[data-testid="confirm-outcome"]')?.textContent).toMatch(/Confirmer|Confirm|تأكيد/)
  })

  it('stock short and vente sans stock Jamais: only Confirmer · attente stock, no second Confirmer', () => {
    const sent: Array<ConfirmStatusTarget | undefined> = []
    renderHarness(false, true, {
      willAwaitStock: true,
      confirmAwaitsStock: true,
      onOutcome: (_outcome, extra) => sent.push(extra?.confirmStatus),
    })
    const rows = menuRows()
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      'confirm-status-AWAITING_STOCK',
      'confirm-status-SCHEDULED',
      'confirm-status-POSTPONED',
    ])
    expect(rows[0]?.textContent).toMatch(/Confirmer · attente stock|Confirm · awaiting stock|تأكيد · انتظار المخزون/)
    expect(rows[0]?.textContent).toMatch(/passe en préparation dès réception|moves to preparation as soon as stock arrives|تنتقل إلى التحضير/i)
    expect(document.querySelector('[data-testid="confirm-status-CONFIRMED"]')).toBeNull()
    expect(rows.map((row) => row.textContent?.[0])).toEqual(['1', '2', '3'])
    assertUniqueImmediateStatuses(rows)
    act(() => {
      rows[0]?.click()
    })
    expect(sent).toEqual(['AWAITING_STOCK'])
    expect(document.querySelector('[data-testid="confirm-outcome"]')?.textContent).toMatch(/attente stock|awaiting stock|انتظار المخزون/)
  })

  it('stock short and vente sans stock allowed: Confirmer plus Mettre en attente de stock', () => {
    const sent: Array<ConfirmStatusTarget | undefined> = []
    renderHarness(false, true, {
      willAwaitStock: true,
      confirmAwaitsStock: false,
      onOutcome: (_outcome, extra) => sent.push(extra?.confirmStatus),
    })
    const rows = menuRows()
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      'confirm-status-CONFIRMED',
      'confirm-status-AWAITING_STOCK',
      'confirm-status-SCHEDULED',
      'confirm-status-POSTPONED',
    ])
    expect(rows[1]?.textContent).toMatch(/Mettre en attente de stock|Put on hold for stock|وضعها في انتظار المخزون/)
    expect(rows.map((row) => row.textContent?.[0])).toEqual(['1', '2', '3', '4'])
    assertUniqueImmediateStatuses(rows)
    act(() => {
      rows[0]?.click()
    })
    expect(sent).toEqual(['CONFIRMED'])
    renderHarness(false, true, {
      willAwaitStock: true,
      confirmAwaitsStock: false,
      onOutcome: (_outcome, extra) => sent.push(extra?.confirmStatus),
    })
    act(() => {
      document.querySelector<HTMLElement>('[data-testid="confirm-status-AWAITING_STOCK"]')?.click()
    })
    expect(sent).toEqual(['CONFIRMED', 'AWAITING_STOCK'])
    const main = document.querySelector('[data-testid="confirm-outcome"]')?.textContent ?? ''
    expect(main).toMatch(/Confirmer|Confirm|تأكيد/)
    expect(main).not.toMatch(/attente stock|awaiting stock|انتظار المخزون/)
  })
})

describe('DecisionPanel schedule popover', () => {
  it('opens schedule after choosing « Livrer plus tard » in the status menu', async () => {
    renderHarness(true, true)
    const scheduled = document.querySelector('[data-testid="confirm-status-SCHEDULED"]') as HTMLElement
    expect(scheduled).toBeTruthy()
    act(() => {
      scheduled.click()
    })
    await flushMicrotasks()
    expect(document.querySelector('[data-testid="schedule-delivery-panel"]')).not.toBeNull()
  })

  it('opens schedule when key 2 is used with the status menu open (parcel mode)', async () => {
    renderHarness(true, true)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }))
    })
    await flushMicrotasks()
    expect(document.querySelector('[data-testid="schedule-delivery-panel"]')).not.toBeNull()
  })
})