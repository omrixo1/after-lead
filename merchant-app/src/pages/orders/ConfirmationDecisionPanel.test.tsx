// @vitest-environment happy-dom
import { act, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'

import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { toAddressValue } from '@/components/address/address-model'

import { DecisionPanel } from './ConfirmationQueuePage'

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
}: {
  parcelMode: boolean
  startMenuOpen?: boolean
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
      const ids = parcelMode
        ? (['CONFIRMED', 'SCHEDULED', 'POSTPONED'] as const)
        : (['CONFIRMED', 'AWAITING_STOCK', 'SCHEDULED', 'POSTPONED'] as const)
      const id = ids[n - 1]
      if (id === 'SCHEDULED') {
        scheduleAfterMenuRef.current = true
        onStatusMenuChange(false)
      }
    }
    function busyIf() {
      return false
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [statusMenuOpen, parcelMode])
  return (
    <DecisionPanel
      order={order}
      busy={false}
      active
      copied={false}
      willAwaitStock={false}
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
      onOutcome={() => undefined}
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

function renderHarness(parcelMode = true, startMenuOpen = false) {
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(<Harness parcelMode={parcelMode} startMenuOpen={startMenuOpen} />)
  })
}

async function flushMicrotasks() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

afterEach(() => {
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
    expect(document.querySelector('[data-outcome="no_answer"]')?.className).toContain('h-[44px]')
    expect(document.querySelector('[data-testid="call-history"]')).toBeNull()
    expect(document.querySelector('[data-testid="confirmation-edit"]')).not.toBeNull()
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