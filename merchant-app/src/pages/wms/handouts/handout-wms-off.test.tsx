// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { HandoutDetail } from '@/lib/wms-handout-api'

const state = vi.hoisted(() => ({ off: true, returned: [] as unknown[] }))

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
    locale: 'fr',
  }),
}))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('./use-return-locations', () => ({
  useLocationsOff: () => state.off,
  useReturnLocations: () => ({ locations: [{ id: 'l1', code: 'A-01', isDefault: false }], loading: false }),
}))
vi.mock('@/lib/wms-handout-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/wms-handout-api')>()),
  returnHandoutLines: vi.fn(async (_t: string, _id: string, lines: unknown[]) => {
    state.returned = lines
    return {}
  }),
}))

import { GapCell } from './HandoutDrawer'
import { HandoutReturnDialog } from './HandoutReturnDialog'

function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => createRoot(host).render(node))
  return host
}

const handout = {
  id: 'h1',
  status: 'OPEN',
  warehouse: { id: 'w', name: 'Main' },
  worker: { userId: 'u', name: 'Ahmed' },
  lines: [
    { id: 'l1', variantId: 'v1', variant: { title: 'Ski Wax' }, taken: 10, prepacked: 4, returnedGood: 0, returnedDamaged: 0, lost: 0, held: 6, packAs: null, plan: [] },
    { id: 'l2', variantId: 'v2', variant: { title: 'Grip' }, taken: 5, prepacked: 5, returnedGood: 0, returnedDamaged: 0, lost: 0, held: 0, packAs: null, plan: [] },
  ],
} as unknown as HandoutDetail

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

describe('Retour du soir', () => {
  beforeEach(() => {
    state.returned = []
    document.body.innerHTML = ''
  })

  it('WMS off: no « Ranger dans » picker; « Bon » is pre-filled with what is still with the packer; saves as is', async () => {
    state.off = true
    mount(<HandoutReturnDialog open handout={handout} onClose={() => undefined} onDone={() => undefined} />)
    expect(document.body.textContent).not.toContain('wmsHandout.return.to')
    const good = document.body.querySelector<HTMLInputElement>('input[aria-label="wmsHandout.return.good"]')!
    expect(good.value).toBe('6')
    const save = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'wmsHandout.return.submit')!
    expect(save.disabled).toBe(false)
    await act(async () => save.click())
    expect(state.returned).toEqual([
      expect.objectContaining({ variantId: 'v1', good: 6, damaged: 0, toLocationId: null }),
    ])
  })

  it('WMS on: the location picker stays', () => {
    state.off = false
    mount(<HandoutReturnDialog open handout={handout} onClose={() => undefined} onDone={() => undefined} />)
    expect(document.body.textContent).toContain('wmsHandout.return.to')
  })
})
