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
vi.mock('@/lib/geo-api', () => ({ searchGeo: vi.fn(), fetchGeoPlaceCoverage: vi.fn() }))

import { fetchGeoPlaceCoverage, searchGeo, type GeoSearchItem, type GeoSearchResponse } from '@/lib/geo-api'
import { ConfirmationAddressCard } from './ConfirmationAddressCard'
import { EMPTY_ADDRESS, type AddressValue } from './address-model'
import { ADDRESS_AUTOSAVE_MS } from './use-address-autosave'

const carrier = { id: 'ca1', name: 'Intigo', carrierKey: 'intigo' }
const place = (p: Partial<GeoSearchItem>): GeoSearchItem => ({
  kind: 'locality',
  locality: null,
  localityAr: null,
  delegation: null,
  delegationAr: null,
  governorate: 'Tunis',
  governorateAr: null,
  zip: null,
  coverage: { covered: true, fee: 7 },
  ...p,
})
const menzah6 = place({ locality: 'El Menzah 6', delegation: 'Ariana Médina', governorate: 'Ariana', zip: '2091' })
const menzah5 = place({ locality: 'El Menzah 5', delegation: 'Ariana Médina', governorate: 'Ariana', zip: '2091' })
const temime = place({
  locality: 'Menzel Temime',
  delegation: 'Menzel Temime',
  governorate: 'Nabeul',
  zip: '8080',
  coverage: { covered: false, fee: 8 },
})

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
const key = (el: HTMLElement, k: string, init: KeyboardEventInit = {}) =>
  act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init })))
function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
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
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
    vi.mocked(searchGeo).mockReset()
    vi.mocked(fetchGeoPlaceCoverage).mockReset()
    vi.mocked(searchGeo).mockImplementation(async (_token, args) => {
      const items = args.mode === 'guess' ? [menzah6, menzah5] : args.q.startsWith('menz') ? [menzah6, menzah5, temime] : []
      return { items, carrier } satisfies GeoSearchResponse
    })
    vi.mocked(fetchGeoPlaceCoverage).mockResolvedValue({ items: [place({ coverage: { covered: true, fee: 7 } })], carrier })
  })
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    vi.useRealTimers()
  })

  it('incomplete: the customer text in full on top, search focused on its best guess, « Délégation manquante » in the header', async () => {
    mount(incomplete, { customerRaw: raw })
    await wait(0)
    expect($('address-said')!.textContent).toContain(`« ${raw} »`)
    expect($('address-status')!.dataset.status).toBe('delegation')
    expect(document.activeElement).toBe(search())
    expect(search().value).toBe(raw)
    expect(vi.mocked(searchGeo).mock.calls[0][1]).toMatchObject({ q: raw, mode: 'guess', carrierAccountId: 'ca1' })
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false'])
    expect(options()[0].textContent).toContain('El Menzah 6')
    expect(options()[0].textContent).toContain('Ariana Médina · Ariana')
    expect(options()[0].textContent).toContain('2091')
    expect(options()[0].textContent).toContain('address.search.covered|carrier=Intigo')
    // One search field instead of gouvernorat / délégation / localité / code postal inputs.
    expect(document.querySelectorAll('input').length).toBe(2)
    expect($('address-zip')).toBeNull()
  })

  it('Enter picks the best guess: gouvernorat, délégation, localité and code postal at once, then saves itself', async () => {
    const { onSave, onDraftChange } = mount(incomplete, { customerRaw: raw })
    await wait(0)
    await key(search(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        shippingGov: 'Ariana',
        shippingCity: 'Ariana Médina',
        shippingLocality: 'El Menzah 6',
        shippingZip: '2091',
      }),
    )
    expect($('address-status')!.dataset.status).toBe('complete')
    expect(options()).toHaveLength(0)
    // Tab → Rue: the search keeps the keyboard and the street is the next stop.
    expect(document.activeElement).toBe(search())
    const stops = [...$('address-card')!.querySelectorAll<HTMLElement>('button, input')].filter(
      (el) => el.getAttribute('tabindex') !== '-1',
    )
    expect(stops.indexOf($('address-street')!)).toBe(stops.indexOf(search()) + 1)
    expect(onSave).not.toHaveBeenCalled()
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({
      shippingGov: 'Ariana',
      shippingCity: 'Ariana Médina',
      shippingLocality: 'El Menzah 6',
      shippingZip: '2091',
    })
    expect($('address-save-hint')!.textContent).toBe('address.autoSaved')
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'address.save')).toBe(false)
  })

  it('typing searches (debounced); ↑ ↓ move, Enter picks; a place out of the carrier zone says « Hors zone »', async () => {
    const { onDraftChange } = mount(incomplete, { customerRaw: raw })
    await wait(0)
    type(search(), 'menz')
    await wait(150)
    await wait(10)
    expect(vi.mocked(searchGeo).mock.calls.at(-1)![1]).toMatchObject({ q: 'menz', mode: 'typed' })
    expect(options()).toHaveLength(3)
    expect(options()[2].textContent).toContain('address.search.outOfZone')
    await key(search(), 'ArrowDown')
    await key(search(), 'ArrowDown')
    expect(options()[2].getAttribute('aria-selected')).toBe('true')
    await key(search(), 'ArrowUp')
    await key(search(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingLocality: 'El Menzah 5' }))
  })

  it('a gouvernorat alone keeps the search open on its délégations (the gouvernorat itself is not offered again)', async () => {
    const tunis = place({ kind: 'governorate' })
    const marsa = place({ kind: 'delegation', delegation: 'La Marsa', zip: '2070' })
    vi.mocked(searchGeo).mockImplementation(async () => ({ items: [tunis, marsa], carrier }))
    const { onDraftChange } = mount({ ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' })
    await wait(0)
    type(search(), 'tunis')
    await wait(150)
    await wait(10)
    expect(options()).toHaveLength(2)
    await key(search(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingGov: 'Tunis', shippingCity: '' }))
    expect($('address-status')!.dataset.status).toBe('delegation')
    expect(search().value).toBe('Tunis ')
    await wait(150)
    await wait(10)
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('La Marsa')])
  })

  it('Esc closes the results, a second Esc leaves the field (page shortcuts work again)', async () => {
    mount(incomplete, { customerRaw: raw })
    await wait(0)
    expect(options().length).toBeGreaterThan(0)
    await key(search(), 'Escape')
    expect(options()).toHaveLength(0)
    expect(document.activeElement).toBe(search())
    await key(search(), 'Escape')
    expect(document.activeElement).not.toBe(search())
  })

  it('complete: one line « Localité · Délégation · Gouvernorat · code postal », street — repère below, coverage right', async () => {
    mount(complete)
    await wait(0)
    expect($('address-search')).toBeNull()
    expect($('address-status')!.dataset.status).toBe('complete')
    const summary = $('address-summary')!
    expect(summary.textContent).toContain('Marsa Plage · La Marsa · Tunis · 2070')
    expect(summary.textContent).toContain('12 rue de Marseille — face à la poste')
    expect(vi.mocked(fetchGeoPlaceCoverage).mock.calls[0][1]).toMatchObject({ gov: 'Tunis', delegation: 'La Marsa', carrierAccountId: 'ca1' })
    expect($('address-coverage')!.dataset.covered).toBe('true')
  })

  it('« Modifier » and the page request (D) open the search', async () => {
    const { rerender } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    expect(document.activeElement).toBe(search())
    expect(search().value).toBe('Marsa Plage · La Marsa · Tunis')
    act(() => search().blur())
    await wait(0)
    expect($('address-search')).toBeNull()
    rerender(1)
    await wait(0)
    expect(document.activeElement).toBe(search())
  })

  it('street: typed changes save once, 600 ms after the last key; Ctrl/Cmd+S at once', async () => {
    const { onSave } = mount(incomplete, { customerRaw: raw })
    await wait(0)
    const street = $('address-street') as HTMLInputElement
    type(street, 'Rue Ibn')
    await wait(ADDRESS_AUTOSAVE_MS - 100)
    type(street, 'Rue Ibn Khaldoun 4')
    await wait(ADDRESS_AUTOSAVE_MS - 1)
    expect(onSave).not.toHaveBeenCalled()
    await wait(1)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({ shippingAddress: 'Rue Ibn Khaldoun 4' })
    type(street, 'Rue Ibn Khaldoun 5')
    await key(street, 's', { metaKey: true })
    expect(onSave).toHaveBeenLastCalledWith({ shippingAddress: 'Rue Ibn Khaldoun 5' })
  })

  it('a failed save keeps the draft as typed (no hint) and still reports it', async () => {
    const { onSave, onDraftChange } = mount(incomplete, {
      customerRaw: raw,
      save: async () => {
        throw new Error('500')
      },
    })
    await wait(0)
    await key(search(), 'Enter')
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingCity: 'Ariana Médina' }))
    expect($('address-status')!.dataset.status).toBe('complete')
    expect($('address-save-hint')!.textContent).toBe('')
  })

  it('« + Repère pour le livreur » reveals the landmark; the code postal changes only through « modifier » (4 digits)', async () => {
    const { onDraftChange } = mount(incomplete, { customerRaw: raw })
    await wait(0)
    expect($('address-landmark')).toBeNull()
    act(() => $('address-landmark-toggle')!.click())
    await wait(0)
    expect(document.activeElement).toBe($('address-landmark'))
    act(() => $('address-zip-edit')!.click())
    await wait(0)
    type($('address-zip') as HTMLInputElement, '20a91x')
    expect(($('address-zip') as HTMLInputElement).value).toBe('2091')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingZip: '2091' }))
  })

  it('missing street only: the street takes the keyboard, highlighted', async () => {
    mount({ ...complete, shippingAddress: '' })
    await wait(0)
    expect($('address-status')!.dataset.status).toBe('street')
    expect(document.activeElement).toBe($('address-street'))
  })
})
