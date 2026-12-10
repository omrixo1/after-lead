// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { HandoutDetail } from '@/lib/wms-handout-api'

const state = vi.hoisted(() => ({ off: true, sent: null as null | Record<string, unknown> }))

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
    locale: 'fr',
  }),
}))
vi.mock('@tanstack/react-query', async (orig) => ({
  ...(await orig<typeof import('@tanstack/react-query')>()),
  useQuery: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({}) }))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('./use-return-locations', () => ({
  useLocationsOff: () => state.off,
  useReturnLocations: () => ({ locations: [{ id: 'l1', code: 'A-01', isDefault: false }], loading: false }),
}))
vi.mock('@/lib/wms-handout-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/wms-handout-api')>()),
  finishHandout: vi.fn(async (_t: string, _id: string, body: Record<string, unknown>) => {
    state.sent = body
    return { ...handoutDone }
  }),
}))

import { GapCell } from './HandoutDrawer'
import { HandoutFinishDialog } from './HandoutFinishDialog'

function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => createRoot(host).render(node))
  return host
}

const handoutDone = vi.hoisted(() => ({
  id: 'h1',
  status: 'CLOSED',
  totals: { prepacked: 7, returnedGood: 2, returnedDamaged: 1, lost: 0 },
}))

describe('handout Écart column', () => {
  it('open: neutral « 10 chez Ahmed », never red « Manquant »', () => {
    const host = mount(<GapCell n={10} open name="Ahmed" />)
    expect(host.textContent).toBe('wmsHandout.gap.with|n=10,name=Ahmed')
    expect(host.querySelector('.text-red-600')).toBeNull()
  })

  it('closed: red « Manquant N » when there is a gap', () => {
    const host = mount(<GapCell n={4} />)
    expect(host.textContent).toBe('wmsHandout.missing|n=4')
    expect(host.querySelector('.text-red-600')).not.toBeNull()
  })
})

const day = {
  id: 'h2',
  status: 'OPEN',
  warehouse: { id: 'w', name: 'Main' },
  worker: { userId: 'u', name: 'Ahmed' },
  openedAt: '2026-12-10T02:25:00.000Z',
  totals: { taken: 10, prepacked: 0, returnedGood: 0, returnedDamaged: 0, lost: 0 },
  lines: [
    {
      id: 'l1',
      variantId: 'v1',
      variant: { title: 'Ski Wax' },
      taken: 10,
      prepacked: 0,
      returnedGood: 0,
      returnedDamaged: 0,
      lost: 0,
      held: 10,
      packAs: null,
      plan: [
        { size: 2, bags: 2, done: 0 },
        { size: 3, bags: 1, done: 0 },
      ],
    },
  ],
} as unknown as HandoutDetail

/** Typing into a controlled React input: native setter + input event. */
function typeInto(el: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function installPointerCapture() {
  const proto = HTMLElement.prototype as HTMLElement & {
    hasPointerCapture?: (id: number) => boolean
    setPointerCapture?: (id: number) => void
    releasePointerCapture?: (id: number) => void
  }
  if (!proto.hasPointerCapture) proto.hasPointerCapture = () => false
  if (!proto.setPointerCapture) proto.setPointerCapture = () => undefined
  if (!proto.releasePointerCapture) proto.releasePointerCapture = () => undefined
}

/** Radix Select: open the labelled trigger and choose an option by its text. */
async function pickOption(label: string, optionText: string) {
  installPointerCapture()
  const trigger = document.body.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)
  if (!trigger) throw new Error(`missing select ${label}`)
  await act(async () => {
    trigger.focus()
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }))
    trigger.click()
  })
  const option = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find((el) =>
    el.textContent?.includes(optionText),
  )
  if (!option) throw new Error(`missing option ${optionText}`)
  await act(async () => {
    option.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0 }))
    option.click()
  })
}
const input = (label: string) => document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const submitBtn = () => [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'wmsHandout.finish.submit')!

describe('Fin de journée', () => {
  beforeEach(() => {
    state.sent = null
    state.off = true
    document.body.innerHTML = ''
  })

  it('pre-fills bags from the morning split; 1 damaged → 2 loose; reconciled; one call; no location picker (WMS off)', async () => {
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    expect(document.body.textContent).not.toContain('wmsHandout.return.to')
    // Only real plan formats (×2 / ×3) — no invented Unité.
    expect(input('Ski Wax x2').value).toBe('2')
    expect(input('Ski Wax x3').value).toBe('1')
    expect(input('wmsHandout.finish.loose').value).toBe('3')
    expect(document.body.querySelector('input[aria-label="Ski Wax x1"]')).toBeNull()
    // The packer hands back one damaged unit: « rendus bons » follows (10 = 4 + 3 + 2 + 1).
    typeInto(input('wmsHandout.finish.damaged'), '1')
    expect(input('wmsHandout.finish.loose').value).toBe('2')
    expect(document.body.querySelector('[aria-label="wmsHandout.finish.reconciled"]')).not.toBeNull()
    // Damage note optional; reason defaults to OTHER on save.
    expect(submitBtn().disabled).toBe(false)
    await act(async () => submitBtn().click())
    expect(state.sent).toMatchObject({
      lines: [
        {
          variantId: 'v1',
          bags: [
            { size: 2, count: 2 },
            { size: 3, count: 1 },
          ],
          good: 2,
          damaged: 1,
          damageReason: 'OTHER',
        },
      ],
      toLocationId: null,
      gapReason: null,
      chargeGapToWorker: null,
    })
    expect(typeof state.sent?.clientMutationId).toBe('string')
  })

  it('a gap needs a reason (OTHER also a note) and is sent with charge flag', async () => {
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    typeInto(input('wmsHandout.finish.loose'), '1') // 4 + 3 + 1 = 8 of 10 → 2 missing
    expect(document.body.textContent).toContain('wmsHandout.finish.gapMissing|n=2')
    expect(submitBtn().disabled).toBe(true)
    await pickOption('wmsHandout.finish.gap.reason', 'wmsHandout.finish.gap.OTHER')
    expect(submitBtn().disabled).toBe(true) // « Autre » needs a note
    const note = document.body.querySelector<HTMLTextAreaElement>('textarea')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, 'carton mouillé')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(submitBtn().disabled).toBe(false)
    await act(async () => submitBtn().click())
    expect(state.sent).toMatchObject({
      gapReason: 'OTHER',
      gapNote: 'carton mouillé',
      chargeGapToWorker: true,
    })
  })

  it('more units than the packer holds: « N en trop » and the button is blocked', () => {
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    typeInto(input('Ski Wax x2'), '6') // 12 + 3 + 3 loose > 10
    expect(document.body.textContent).toContain('wmsHandout.finish.gapExtra')
    expect(submitBtn().disabled).toBe(true)
  })

  it('WMS on: the shelf picker for loose units stays', () => {
    state.off = false
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    typeInto(input('wmsHandout.finish.damaged'), '0')
    // Loose > 0 with WMS on shows the location picker (prefill already leaves 3 loose).
    expect(document.body.textContent).toContain('wmsHandout.return.to')
  })
})
