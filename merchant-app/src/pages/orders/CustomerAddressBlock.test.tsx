// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
  }),
}))
const fetchDivisions = vi.fn()
vi.mock('@/lib/shipper-api', () => ({ fetchShipperDivisions: (...a: unknown[]) => fetchDivisions(...a) }))

import { addressGaps } from './address-gaps'
import { CustomerAddressBlock } from './CustomerAddressBlock'

type Order = Parameters<typeof CustomerAddressBlock>[0]['order']

const complete: Order = {
  customerName: 'Sami Ben Ali',
  shippingAddress: '12 rue de Marseille, Lafayette',
  shippingGov: 'Tunis',
  shippingCity: 'Bab Bhar',
  phone2: '+21620111222',
  history: { count: 0 },
}

function mount(order: Order, onSave = vi.fn(), focusCityWhenMissing = false) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <CustomerAddressBlock
        token="tok"
        order={order}
        governorates={['Tunis', 'Sfax']}
        govLabel={(g) => g ?? ''}
        divisions={null}
        onDivisionsLoad={() => undefined}
        focusCityWhenMissing={focusCityWhenMissing}
        onSave={onSave}
      />,
    )
  })
  return { onSave, host }
}

const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const key = (el: HTMLElement, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
const blur = (el: HTMLElement) => act(() => void el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))

describe('addressGaps', () => {
  it('incomplete = no street or no délégation (dash-only counts as empty)', () => {
    expect(addressGaps({ shippingAddress: 'x', shippingCity: 'y' }).incomplete).toBe(false)
    expect(addressGaps({ shippingAddress: '', shippingCity: 'y' })).toMatchObject({ street: true, incomplete: true })
    expect(addressGaps({ shippingAddress: 'x', shippingCity: ' - ' })).toMatchObject({ city: true, incomplete: true })
  })
})

describe('CustomerAddressBlock', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    fetchDivisions.mockReset().mockResolvedValue({ level1: [], level2: [] })
  })

  it('always shows the street, gouvernorat · délégation and phone 2 (no click to expand)', () => {
    mount(complete)
    expect($('address-address')!.textContent).toContain('12 rue de Marseille')
    expect($('address-gov')!.textContent).toBe('Tunis')
    expect($('address-city')!.textContent).toBe('Bab Bhar')
    expect($('customer-phone2')!.textContent).toContain('+21620111222')
    expect($('address-incomplete')).toBeNull()
    expect(document.querySelector('input,select')).toBeNull()
  })

  it('a missing délégation takes the focus only when the carrier requires it', () => {
    const noCity = { ...complete, shippingCity: '' }
    mount(noCity, vi.fn(), true)
    expect(document.activeElement).toBe($('address-city-input'))
    document.body.innerHTML = ''
    mount(noCity, vi.fn(), false)
    expect(document.activeElement).not.toBe($('address-city-input'))
  })

  it('name and the new-customer badge share one line', () => {
    mount(complete)
    const row = $('customer-block')!.firstElementChild!
    expect(row.textContent).toContain('Sami Ben Ali')
    expect(row.textContent).toContain('confirmationQueue.customer.new')
  })

  it('click → edit in place; Enter saves only that field; Esc cancels', () => {
    const { onSave } = mount(complete)
    act(() => $('address-address')!.click())
    const input = $('address-address-input') as HTMLInputElement
    expect(input.value).toBe('12 rue de Marseille, Lafayette')
    type(input, '12 rue de Marseille, Lafayette, 2e étage')
    key(input, 'Escape')
    expect(onSave).not.toHaveBeenCalled()
    expect($('address-address-input')).toBeNull()
    expect($('address-address')!.textContent).toContain('Lafayette')
    expect($('address-address')!.textContent).not.toContain('2e étage')

    act(() => $('address-address')!.click())
    const again = $('address-address-input') as HTMLInputElement
    type(again, 'Nouvelle adresse')
    key(again, 'Enter')
    blur(again) // Enter then blur: still a single save
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({ shippingAddress: 'Nouvelle adresse' })
  })

  it('blur saves; unchanged value saves nothing', () => {
    const { onSave } = mount(complete)
    act(() => $('address-city')!.click())
    const input = $('address-city-input') as HTMLInputElement
    blur(input)
    expect(onSave).not.toHaveBeenCalled()
    act(() => $('address-city')!.click())
    const next = $('address-city-input') as HTMLInputElement
    type(next, 'La Marsa')
    blur(next)
    expect(onSave).toHaveBeenCalledWith({ shippingCity: 'La Marsa' })
  })

  it('gouvernorat is a select that saves on change', () => {
    const { onSave } = mount(complete)
    act(() => $('address-gov')!.click())
    const select = $('address-gov-input') as HTMLSelectElement
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(select, 'Sfax')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onSave).toHaveBeenCalledWith({ shippingGov: 'Sfax' })
  })

  it('missing street → the street field is pre-opened (orange), no click needed', () => {
    const { onSave } = mount({ ...complete, shippingAddress: '' })
    const input = $('address-address-input') as HTMLInputElement
    expect(input).not.toBeNull()
    expect(input.className).toContain('border-amber')
    expect(document.activeElement).not.toBe(input) // never steals the keyboard from the call shortcuts
    type(input, '5 avenue Habib Bourguiba')
    blur(input)
    expect(onSave).toHaveBeenCalledWith({ shippingAddress: '5 avenue Habib Bourguiba' })
  })

  it('missing délégation (street present) → the délégation field is pre-opened', () => {
    mount({ ...complete, shippingCity: '' })
    expect($('address-city-input')).not.toBeNull()
    expect($('address-address-input')).toBeNull()
  })

  it('same three rows whether complete or incomplete (no layout shift)', () => {
    const rows = (o: Order) => {
      document.body.innerHTML = ''
      mount(o)
      return [...$('customer-block')!.children].map((c) => c.className)
    }
    const full = rows(complete)
    expect(rows({ ...complete, shippingAddress: '', shippingCity: '', phone2: null })).toEqual(full)
    expect(full).toEqual(['flex h-8 items-center gap-2', 'h-10', expect.stringContaining('h-8')])
  })

  it('délégation suggestions load from the carrier only while that field is open', () => {
    mount(complete)
    expect(fetchDivisions).not.toHaveBeenCalled()
  })
})
