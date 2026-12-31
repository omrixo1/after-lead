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
const deleg = () => $('address-deleg-input') as HTMLInputElement
const govInput = () => $('address-gov')!.querySelector('input') as HTMLInputElement
const options = () => [...document.querySelectorAll<HTMLElement>('[data-testid="address-deleg-option"]')]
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

  it('incomplete: customer text on top, délégation focused, no global search; guess stays in the chosen gouvernorat', async () => {
    mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    expect($('address-said')!.textContent).toContain(`« ${raw} »`)
    expect($('address-search')).toBeNull()
    expect(document.activeElement).toBe(deleg())
    expect($('address-gov')).not.toBeNull()
    expect($('address-deleg')).not.toBeNull()
    expect(govInput().value).toMatch(/Tunis/)
    expect(deleg().value).not.toMatch(/Beni Khalled|بني خلاد/)
    expect($('address-street')!.tagName).toBe('TEXTAREA')
    expect(document.querySelector('kbd')!.textContent).toBe('D')
    expect($('address-unsaved')!.textContent).toBe('address.unsaved')
    expect($('address-save')).not.toBeNull()
    expect($('address-cancel')).not.toBeNull()
  })

  it('keeps a trailing space while typing the exact address (no trim until save)', async () => {
    mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    const street = $('address-street') as HTMLTextAreaElement
    typeArea(street, 'Tunis ')
    expect(street.value).toBe('Tunis ')
    typeArea(street, 'Tunis sidi hsine')
    expect(street.value).toBe('Tunis sidi hsine')
  })

  it('confident guess without a chosen gouvernorat still fills gov + délégation', async () => {
    mount({ ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' }, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    expect(govInput().value).toMatch(/Ariana/)
    expect(deleg().value).toMatch(/Ariana Médina|أريانة/)
    expect($('address-status')!.dataset.status).toBe('complete')
  })

  it('Arabic « سليمان » with Nabeul already chosen prefills Soliman, never Beni Khalled', async () => {
    mount({ ...EMPTY_ADDRESS, shippingGov: 'Nabeul', shippingAddress: 'Rue 1' }, { customerRaw: 'سليمان قرب السوق' })
    await flushGeo()
    await wait(0)
    expect(govInput().value).toMatch(/Nabeul|نابل/)
    expect(deleg().value).toMatch(/Soliman|سليمان/)
    expect(deleg().value).not.toMatch(/Beni Khalled|بني خلاد/)
  })

  it('« نابل » alone leaves the délégation empty', async () => {
    mount({ ...EMPTY_ADDRESS, shippingGov: 'Nabeul', shippingAddress: 'Rue 1' }, { customerRaw: 'نابل' })
    await flushGeo()
    await wait(0)
    expect(deleg().value).toBe('')
    expect($('address-status')!.dataset.status).toBe('delegation')
  })

  it('ambiguous customer text leaves gouvernorat + délégation empty', async () => {
    mount({ ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' }, { customerRaw: 'ezzouhour' })
    await flushGeo()
    await wait(0)
    expect(govInput().value).toBe('')
    expect(deleg().value).toBe('')
    expect($('address-status')!.dataset.status).toBe('governorate')
  })

  it('« Test, Béja » does not prefill a délégation or a contradicting gouvernorat', async () => {
    mount({ ...EMPTY_ADDRESS, shippingAddress: 'Test' }, { customerRaw: 'Test, Béja' })
    await flushGeo()
    await wait(0)
    expect(govInput().value).toBe('')
    expect(deleg().value).toBe('')
    expect($('address-status')!.dataset.status).toBe('governorate')
    expect($('address-status')!.textContent).toBe('address.missing.governorate')
  })

  it('délégation searches every gouvernorat when none is set; a localité name returns its délégation', async () => {
    const { onDraftChange } = mount({ ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' })
    await flushGeo()
    await wait(0)
    act(() => deleg().focus())
    type(deleg(), 'marsa safsaf')
    await wait(0)
    expect(options().some((o) => o.textContent?.includes('La Marsa'))).toBe(true)
    await key(deleg(), 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ shippingGov: 'Tunis', shippingCity: 'La Marsa' }),
    )
  })

  it('with a gouvernorat set, results stay in it; « Chercher partout » finds another gouvernorat and fills it', async () => {
    const { onDraftChange } = mount({ ...EMPTY_ADDRESS, shippingGov: 'Tunis', shippingAddress: 'Rue 1' })
    await flushGeo()
    await wait(0)
    act(() => deleg().focus())
    type(deleg(), 'ariana medina')
    await wait(0)
    expect(options().every((o) => !o.textContent?.includes('Ariana Médina'))).toBe(true)
    expect($('address-deleg-everywhere')).not.toBeNull()
    act(() => $('address-deleg-everywhere')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    act(() => $('address-deleg-everywhere')!.click())
    await wait(0)
    expect(options().some((o) => o.textContent?.includes('Ariana Médina'))).toBe(true)
    const hit = options().find((o) => o.textContent?.includes('Ariana Médina'))!
    act(() => hit.click())
    expect(onDraftChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ shippingGov: 'Ariana', shippingCity: 'Ariana Médina' }),
    )
  })

  it('complete: one line « Délégation · Gouvernorat », exact address with the landmark appended, fee under the zone', async () => {
    mount(complete)
    await wait(0)
    await wait(0)
    expect($('address-search')).toBeNull()
    expect($('address-status')!.dataset.status).toBe('complete')
    const summary = $('address-summary')!
    expect(summary.textContent).toContain('La Marsa · Tunis')
    expect(summary.textContent).toContain('12 rue de Marseille — face à la poste')
    expect(vi.mocked(fetchGeoCarrierCoverage).mock.calls[0][1]).toBe('ca1')
    expect($('address-fee')!.textContent).toContain('7,000 TND')
    expect($('address-coverage')).toBeNull()
  })

  it('shows the Hors zone coverage chip when the carrier does not cover the place', async () => {
    vi.mocked(fetchGeoCarrierCoverage).mockResolvedValue({
      ...coverage,
      coveredGovernorates: ['Sfax'],
    })
    mount(complete)
    await wait(0)
    await wait(0)
    expect($('address-coverage')).not.toBeNull()
    expect($('address-coverage')!.dataset.covered).toBe('false')
    expect($('address-coverage')!.textContent).toContain('address.search.outOfZone')
  })

  it('« Modifier » and the page request (D) open the délégation combobox; blur does not fold the card', async () => {
    const { rerender } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    expect(document.activeElement).toBe(deleg())
    expect(($('address-street') as HTMLTextAreaElement).value).toBe('12 rue de Marseille — face à la poste')
    expect($('address-fee')).not.toBeNull()
    expect($('address-unsaved')).not.toBeNull()
    act(() => deleg().blur())
    await wait(150)
    expect($('address-deleg-input')).not.toBeNull()
    act(() => $('address-save')!.click())
    await wait(0)
    expect($('address-deleg-input')).toBeNull()
    rerender(1)
    await wait(0)
    expect(document.activeElement).toBe(deleg())
  })

  it('Annuler restores the previous values; Enregistrer folds to the summary', async () => {
    const { onSave } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    typeArea($('address-street') as HTMLTextAreaElement, 'Rue neuve')
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ shippingAddress: 'Rue neuve' }))
    await act(async () => {
      $('address-cancel')!.click()
    })
    await wait(0)
    expect($('address-summary')!.textContent).toContain('12 rue de Marseille — face à la poste')
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ shippingAddress: '12 rue de Marseille', shippingLandmark: 'face à la poste' }),
    )
    act(() => $('address-edit')!.click())
    await wait(0)
    typeArea($('address-street') as HTMLTextAreaElement, 'Rue sauvée')
    await act(async () => {
      $('address-save')!.click()
    })
    await wait(0)
    expect($('address-summary')!.textContent).toContain('Rue sauvée')
    expect($('address-unsaved')).toBeNull()
  })

  it('exact address: typed changes save once, 600 ms after the last key; Ctrl/Cmd+S at once; landmark cleared', async () => {
    const { onSave } = mount(incomplete, { customerRaw: raw })
    await flushGeo()
    await wait(0)
    const street = $('address-street') as HTMLTextAreaElement
    typeArea(street, 'Rue Ibn')
    await wait(ADDRESS_AUTOSAVE_MS - 100)
    typeArea(street, 'Rue Ibn Khaldoun 4')
    await wait(ADDRESS_AUTOSAVE_MS - 1)
    expect(onSave).not.toHaveBeenCalled()
    await wait(1)
    expect(onSave).toHaveBeenCalled()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ shippingAddress: 'Rue Ibn Khaldoun 4' }))
    typeArea(street, 'Rue Ibn Khaldoun 5')
    await key(street, 's', { metaKey: true })
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ shippingAddress: 'Rue Ibn Khaldoun 5' }))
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

  it('a failed save keeps the draft (no hint) and still reports it', async () => {
    const { onSave, onDraftChange } = mount(
      { ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' },
      {
        save: async () => {
          throw new Error('500')
        },
      },
    )
    await flushGeo()
    await wait(0)
    act(() => deleg().focus())
    type(deleg(), 'la marsa')
    await wait(0)
    await key(deleg(), 'Enter')
    await wait(ADDRESS_AUTOSAVE_MS)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingCity: 'La Marsa' }))
    expect($('address-status')!.dataset.status).toBe('complete')
    expect($('address-save-hint')!.textContent).toBe('')
  })

  it('changing the gouvernorat clears délégation and localité', async () => {
    const { onDraftChange } = mount(complete)
    await wait(0)
    act(() => $('address-edit')!.click())
    await wait(0)
    const gov = govInput()
    act(() => gov.focus())
    type(gov, 'Ariana')
    await key(gov, 'Enter')
    expect(onDraftChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ shippingGov: 'Ariana', shippingCity: '', shippingLocality: '' }),
    )
  })

  it('gov + délégation set: status is complete even when the exact address is empty', async () => {
    mount({ ...complete, shippingAddress: '', shippingLandmark: '' })
    await wait(0)
    expect($('address-status')!.dataset.status).toBe('complete')
    expect($('address-status')!.textContent).toBe('address.complete')
    expect($('address-street')).toBeNull()
    expect(document.body.textContent).not.toContain('address.missing.street')
  })

  it('the exact-address label says the street is optional, and a short street stays complete', async () => {
    const { onDraftChange } = mount({ ...complete, shippingAddress: 'ab', shippingLandmark: '' })
    await wait(0)
    expect($('address-status')!.dataset.status).toBe('complete')
    act(() => $('address-edit')!.click())
    await wait(0)
    expect(document.body.textContent).toContain('address.exact')
    typeArea($('address-street') as HTMLTextAreaElement, 'abc')
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ shippingAddress: 'abc' }))
    expect($('address-status')!.dataset.status).toBe('complete')
  })
})
