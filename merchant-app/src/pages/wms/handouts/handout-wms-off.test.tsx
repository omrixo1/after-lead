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
    return { ...handoutDone, status: body.close === false ? 'OPEN' : 'CLOSED' }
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
const btn = (label: string) => [...document.body.querySelectorAll('button')].find((b) => b.textContent === label)!

describe('Retour (declare + close)', () => {
  beforeEach(() => {
    state.sent = null
    state.off = true
    document.body.innerHTML = ''
  })

  it('pre-fills bags; never auto-balances rendus; rest-good link; Enregistrer leaves open', async () => {
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    expect(document.body.textContent).toContain('wmsHandout.retour.title')
    expect(document.body.textContent).not.toContain('wmsHandout.return.to')
    expect(input('Ski Wax x2').value).toBe('2')
    expect(input('Ski Wax x3').value).toBe('1')
    expect(input('wmsHandout.finish.loose').value).toBe('0')
    // Held left = 10 − 7 = 3
    expect(document.body.textContent).toContain('wmsHandout.retour.restGood')
    await act(async () => {
      ;[...document.body.querySelectorAll('button')]
        .find((b) => b.textContent === 'wmsHandout.retour.restGood')!
        .click()
    })
    expect(input('wmsHandout.finish.loose').value).toBe('3')
    // Mid-shift: Enregistrer is primary
    expect(btn('wmsHandout.retour.save').disabled).toBe(false)
    await act(async () => btn('wmsHandout.retour.save').click())
    expect(state.sent).toMatchObject({
      close: false,
      lines: [
        {
          variantId: 'v1',
          bags: [
            { size: 2, count: 2 },
            { size: 3, count: 1 },
          ],
          good: 3,
          damaged: 0,
        },
      ],
    })
  })

  it('Clôturer with leftover requires gap reason; overdue makes Clôturer primary', async () => {
    mount(<HandoutFinishDialog open overdue handout={day} onClose={() => undefined} onDone={() => undefined} />)
    // Prefill leaves 3 held → gap block for close
    expect(document.body.textContent).toContain('wmsHandout.finish.gap.reason')
    expect(btn('wmsHandout.retour.close').disabled).toBe(true)
    await pickOption('wmsHandout.finish.gap.reason', 'wmsHandout.finish.gap.LOST')
    expect(btn('wmsHandout.retour.close').disabled).toBe(false)
    await act(async () => btn('wmsHandout.retour.close').click())
    expect(state.sent).toMatchObject({
      close: true,
      gapReason: 'LOST',
      chargeGapToWorker: true,
    })
  })

  it('more units than held blocks both actions', () => {
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    typeInto(input('Ski Wax x2'), '6')
    expect(btn('wmsHandout.retour.save').disabled).toBe(true)
    expect(btn('wmsHandout.retour.close').disabled).toBe(true)
  })

  it('WMS on: the shelf picker for loose units stays', async () => {
    state.off = false
    mount(<HandoutFinishDialog open handout={day} onClose={() => undefined} onDone={() => undefined} />)
    await act(async () => {
      ;[...document.body.querySelectorAll('button')]
        .find((b) => b.textContent === 'wmsHandout.retour.restGood')!
        .click()
    })
    expect(document.body.textContent).toContain('wmsHandout.return.to')
  })
})
