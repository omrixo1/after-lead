// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    locale: 'fr',
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
  }),
}))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({ tenantId: 't1', userId: 'u1' }) }))
vi.mock('@/lib/geo-api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/geo-api')>('@/lib/geo-api')
  return {
    ...actual,
    fetchGeoCarrierCoverage: vi.fn(),
  }
})

import { fetchGeoCarrierCoverage } from '@/lib/geo-api'
import { loadClientGeo } from '@/lib/load-client-geo'
import { ConfirmationAddressCard } from './ConfirmationAddressCard'
import { EMPTY_ADDRESS, type AddressValue } from './address-model'
import { ADDRESS_AUTOSAVE_MS } from './use-address-autosave'

const coverage = {
  carrier: { id: 'ca1', name: 'Intigo', carrierKey: 'intigo' },
  coveredGovernorates: ['Tunis', 'Ariana'],
  baseFee: 7,
  tariff: null,
}

/** #1062 of `vea`: gouvernorat only, the customer wrote the place in free text. */
const incomplete: AddressValue = { ...EMPTY_ADDRESS, shippingGov: 'Tunis', shippingAddress: 'Rue Ibn Khaldoun, imm. Les Jasmins' }
const raw = 'Tunis, menzah 6 près de la pharmacie'
const complete: AddressValue = {
  ...EMPTY_ADDRESS,
  shippingGov: 'Tunis',
  shippingCity: 'La Marsa',
  shippingLocality: 'Marsa Plage',
  shippingZip: '2070',
  shippingAddress: '12 rue de Marseille',
  shippingLandmark: 'face à la poste',
}

const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const search = () => $('address-search') as HTMLInputElement
const options = () => [...document.querySelectorAll<HTMLElement>('[data-testid="address-search-option"]')]
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const flushGeo = () =>
  act(async () => {
    await loadClientGeo()
  })
const key = (el: HTMLElement, k: string, init: KeyboardEventInit = {}) =>
  act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init })))
function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function typeArea(el: HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

let root: Root | null = null
function mount(
  value: AddressValue,
  opts: { customerRaw?: string; save?: (patch: Partial<AddressValue>) => Promise<unknown>; focusSearchRequest?: number } = {},
) {
  const onSave = vi.fn(opts.save ?? (async () => undefined))
  const onDraftChange = vi.fn<(draft: AddressValue) => void>()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const render = (focusSearchRequest = opts.focusSearchRequest ?? 0) =>
    act(() => {
      root!.render(
        <QueryClientProvider client={client}>
          <ConfirmationAddressCard
            value={value}
            onSave={onSave}
            onDraftChange={onDraftChange}
            customerRaw={opts.customerRaw}
            carrierAccountId="ca1"
            focusSearchRequest={focusSearchRequest}
          />
        </QueryClientProvider>,
      )
    })
  render()
  return { onSave, onDraftChange, rerender: render }
}

describe('ConfirmationAddressCard', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    vi.useRealTimers()
    await loadClientGeo()
    vi.useFakeTimers()
    vi.mocked(fetchGeoCarrierCoverage).mockReset()
    vi.mocked(fetchGeoCarrierCoverage).mockResolvedValue(coverage)
  })
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    vi.useRealTimers()
  })

  it('incomplete: the customer text in full on top, search focused on its best guess, « Délégation manquante » in the header', async () => {
    mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    expect($('address-said')!.textContent).toContain(`« ${raw} »`)
    expect($('address-status')!.dataset.status).toBe('delegation')
    expect(document.activeElement).toBe(search())
    expect(search().value).toBe(raw)
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', ...options().slice(1).map(() => 'false')])
    expect(options()[0].textContent).toContain('El Menzah 6')
    expect(options()[0].textContent).toContain('Ariana Médina · Ariana')
    expect(options()[0].textContent).toContain('2091')
    expect(options()[0].textContent).not.toContain('address.search.covered')
    expect($('address-gov')).not.toBeNull()
    expect($('address-deleg')).not.toBeNull()
    expect($('address-locality')).toBeNull()
    expect($('address-zip')).toBeNull()
    expect($('address-landmark')).toBeNull()
    expect($('address-street')!.tagName).toBe('TEXTAREA')
  })

  it('Enter picks the best guess: gouvernorat, délégation, silent localité and code postal, locality at the start of the exact address', async () => {
    const { onSave, onDraftChange } = mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    await key(search(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        shippingGov: 'Ariana',
        shippingCity: 'Ariana Médina',
        shippingLocality: 'El Menzah 6',
        shippingZip: '2091',
        shippingAddress: 'El Menzah 6, Rue Ibn Khaldoun, imm. Les Jasmins',
      }),
    )
    expect($('address-status')!.dataset.status).toBe('complete')
    expect(options()).toHaveLength(0)
    expect(($('address-street') as HTMLTextAreaElement).value).toBe(
      'El Menzah 6, Rue Ibn Khaldoun, imm. Les Jasmins',
    )
    expect(onSave).not.toHaveBeenCalled()
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({
      shippingGov: 'Ariana',
      shippingCity: 'Ariana Médina',
      shippingLocality: 'El Menzah 6',
      shippingZip: '2091',
      shippingAddress: 'El Menzah 6, Rue Ibn Khaldoun, imm. Les Jasmins',
    })
    expect($('address-save-hint')!.textContent).toBe('address.autoSaved')
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'address.save')).toBe(false)
  })

  it('typing searches at once; ↑ ↓ move, Enter picks; a place out of the carrier zone says « Hors zone »', async () => {
    const { onDraftChange } = mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    type(search(), 'menz')
    await wait(0)
    expect(options().length).toBeGreaterThan(1)
    expect(options().every((o) => !o.textContent?.includes('address.search.covered'))).toBe(true)
    type(search(), 'menzel temime')
    await wait(0)
    expect(options().some((o) => o.textContent?.includes('address.search.outOfZone'))).toBe(true)
    type(search(), 'menz')
    await wait(0)
    await key(search(), 'ArrowDown')
    await key(search(), 'ArrowDown')
    expect(options()[2]?.getAttribute('aria-selected') ?? options().at(-1)!.getAttribute('aria-selected')).toBe('true')
    await key(search(), 'ArrowUp')
    await key(search(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingGov: expect.any(String) }))
  })

  it('a gouvernorat alone keeps the search open on its délégations (the gouvernorat itself is not offered again)', async () => {
    const { onDraftChange } = mount({ ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' })
    await flushGeo()
    await wait(0)
    type(search(), 'tunis')
    await wait(0)
    expect(options().length).toBeGreaterThan(0)
    await key(search(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingGov: 'Tunis' }))
    expect($('address-status')!.dataset.status).toBe('delegation')
    expect(search().value.startsWith('Tunis')).toBe(true)
    await wait(0)
    expect(options().every((o) => !/^Tunis$/.test(o.querySelector('span')?.textContent ?? ''))).toBe(true)
  })

  it('Esc closes the results, a second Esc leaves the field (page shortcuts work again)', async () => {
    mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    expect(options().length).toBeGreaterThan(0)
    await key(search(), 'Escape')
    expect(options()).toHaveLength(0)
    expect(document.activeElement).toBe(search())
    await key(search(), 'Escape')
    expect(document.activeElement).not.toBe(search())
  })

  it('complete: one line « Délégation · Gouvernorat », exact address with the landmark appended, fee once', async () => {
    mount(complete)
    await wait(0)
    expect($('address-search')).toBeNull()
    expect($('address-status')!.dataset.status).toBe('complete')
    const summary = $('address-summary')!
    expect(summary.textContent).toContain('La Marsa · Tunis')
    expect(summary.textContent).not.toContain('2070')
    expect(summary.textContent).toContain('12 rue de Marseille — face à la poste')
    expect(vi.mocked(fetchGeoCarrierCoverage).mock.calls[0][1]).toBe('ca1')
    expect($('address-fee')!.textContent).toContain('address.deliveryFee')
    expect($('address-coverage')).toBeNull()
  })

  it('« Modifier » and the page request (D) open the search', async () => {
    const { rerender } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    expect(document.activeElement).toBe(search())
    expect(search().value).toBe('La Marsa · Tunis')
    expect(($('address-street') as HTMLTextAreaElement).value).toBe('12 rue de Marseille — face à la poste')
    act(() => search().blur())
    await wait(0)
    expect($('address-search')).toBeNull()
    rerender(1)
    await wait(0)
    expect(document.activeElement).toBe(search())
  })

  it('exact address: typed changes save once, 600 ms after the last key; Ctrl/Cmd+S at once; landmark cleared', async () => {
    const { onSave } = mount(incomplete, { customerRaw: raw })
    await wait(0)
    const street = $('address-street') as HTMLTextAreaElement
    typeArea(street, 'Rue Ibn')
    await wait(ADDRESS_AUTOSAVE_MS - 100)
    typeArea(street, 'Rue Ibn Khaldoun 4')
    await wait(ADDRESS_AUTOSAVE_MS - 1)
    expect(onSave).not.toHaveBeenCalled()
    await wait(1)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({ shippingAddress: 'Rue Ibn Khaldoun 4' })
    typeArea(street, 'Rue Ibn Khaldoun 5')
    await key(street, 's', { metaKey: true })
    expect(onSave).toHaveBeenLastCalledWith({ shippingAddress: 'Rue Ibn Khaldoun 5' })
  })

  it('editing an order with a landmark writes the composed text and clears the landmark', async () => {
    const { onSave } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    const street = $('address-street') as HTMLTextAreaElement
    expect(street.value).toBe('12 rue de Marseille — face à la poste')
    typeArea(street, '12 rue de Marseille — face à la poste, étage 2')
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledWith({
      shippingAddress: '12 rue de Marseille — face à la poste, étage 2',
      shippingLandmark: '',
    })
  })

  it('a failed save keeps the draft as typed (no hint) and still reports it', async () => {
    const { onSave, onDraftChange } = mount(incomplete, {
      customerRaw: raw,
      save: async () => {
        throw new Error('500')
      },
    })
    await flushGeo()
    await wait(0)
    await key(search(), 'Enter')
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingCity: 'Ariana Médina' }))
    expect($('address-status')!.dataset.status).toBe('complete')
    expect($('address-save-hint')!.textContent).toBe('')
  })

  it('changing the gouvernorat clears délégation and localité; locality, zip and landmark stay off the card', async () => {
    const { onDraftChange } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    const gov = $('address-gov')!.querySelector('input') as HTMLInputElement
    act(() => gov.focus())
    type(gov, 'Ariana')
    await key(gov, 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ shippingGov: 'Ariana', shippingCity: '', shippingLocality: '' }),
    )
    expect($('address-zip')).toBeNull()
    expect($('address-locality')).toBeNull()
    expect($('address-landmark')).toBeNull()
  })

  it('missing exact address only: the textarea takes the keyboard, highlighted', async () => {
    mount({ ...complete, shippingAddress: '', shippingLandmark: '' })
    await wait(0)
    expect($('address-status')!.dataset.status).toBe('street')
    expect(document.activeElement).toBe($('address-street'))
  })

  it('« Adresse manquante » stays until the exact address has 3 characters', async () => {
    const { onDraftChange } = mount({ ...complete, shippingAddress: 'ab', shippingLandmark: '' })
    await wait(0)
    expect($('address-status')!.dataset.status).toBe('street')
    typeArea($('address-street') as HTMLTextAreaElement, 'abc')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingAddress: 'abc' }))
    expect($('address-status')!.dataset.status).toBe('complete')
  })
})
