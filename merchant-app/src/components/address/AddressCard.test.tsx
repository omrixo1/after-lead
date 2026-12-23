// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    locale: 'fr',
    t: (key: string, v?: Record<string, string | number>) =>
      v ? `${key}|${Object.entries(v).map(([k, x]) => `${k}=${x}`).join(',')}` : key,
  }),
}))

import { CustomerAddressBlock } from '@/pages/orders/CustomerAddressBlock'
import { AddressCard, customerRawText } from './AddressCard'
import {
  addressIssues,
  addressPatch,
  EMPTY_ADDRESS,
  savableAddressPatch,
  zoneEditInvalid,
  type AddressValue,
} from './address-model'

const complete: AddressValue = {
  ...EMPTY_ADDRESS,
  shippingAddress: '12 rue de Marseille, Lafayette',
  shippingGov: 'Tunis',
  shippingCity: 'La Marsa',
}

function mount(value: AddressValue, opts: { requireDelegation?: boolean; customerRaw?: string } = {}) {
  const onSave = vi.fn<(patch: Partial<AddressValue>) => void>()
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <AddressCard
        value={value}
        onSave={onSave}
        requireDelegation={opts.requireDelegation ?? true}
        customerRaw={opts.customerRaw}
      />,
    )
  })
  return { onSave, host }
}

const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const govCombo = () => $('address-gov')!.querySelector<HTMLInputElement>('[role="combobox"]')!
const combo = () => $('address-deleg')!.querySelector<HTMLInputElement>('[role="combobox"]')!
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => o.textContent)
const buttonByText = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!
function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Pick a gouvernorat from the shared combobox (no native &lt;select&gt;). */
function pickGov(name: string) {
  const input = govCombo()
  act(() => {
    input.focus()
    input.dispatchEvent(new FocusEvent('focus', { bubbles: true }))
  })
  type(input, name)
  const opt = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) =>
    (o.textContent ?? '').includes(name),
  )
  expect(opt).toBeTruthy()
  act(() => opt!.click())
}
const key = (el: HTMLElement, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
const submit = async () => {
  await act(async () => {
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

describe('address model', () => {
  it('confirming: gouvernorat AND délégation (of that gouvernorat) are both mandatory, free text is not a délégation', () => {
    const blocks = (v: AddressValue) => {
      const i = addressIssues(v, { requireDelegation: true })
      return i.governorate || i.delegation
    }
    expect(blocks(complete)).toBe(false)
    expect(blocks({ ...complete, shippingGov: '' })).toBe(true)
    expect(blocks({ ...complete, shippingCity: '' })).toBe(true)
    expect(blocks({ ...complete, shippingCity: 'Ennasr 2' })).toBe(true)
    expect(blocks({ ...complete, shippingGov: 'Ariana', shippingCity: 'La Marsa' })).toBe(true)
  })

  it('délégation must come from the list of its gouvernorat when the carrier requires it', () => {
    expect(addressIssues(complete, { requireDelegation: true }).incomplete).toBe(false)
    expect(addressIssues({ ...complete, shippingCity: 'Sfax Ville' }, { requireDelegation: true })).toMatchObject({
      delegation: true,
      first: 'shippingCity',
    })
    expect(addressIssues({ ...complete, shippingCity: '' }, { requireDelegation: false }).incomplete).toBe(false)
    expect(addressIssues({ ...complete, shippingAddress: ' - ' }, { requireDelegation: false })).toMatchObject({
      street: true,
      incomplete: false,
      first: null,
    })
    expect(addressIssues({ ...complete, shippingAddress: 'ab' }, { requireDelegation: false })).toMatchObject({
      street: true,
      incomplete: false,
    })
    expect(addressIssues({ ...complete, shippingAddress: '', shippingLandmark: 'près de la mosquée' }, { requireDelegation: false }).incomplete).toBe(false)
    expect(addressIssues({ ...complete, shippingGov: '' }, { requireDelegation: false }).first).toBe('shippingGov')
  })

  it('a délégation of another gouvernorat is always wrong (La Marsa under Ariana)', () => {
    const wrong = { ...complete, shippingGov: 'Ariana', shippingCity: 'La Marsa' }
    expect(addressIssues(wrong, { requireDelegation: false })).toMatchObject({
      delegation: true,
      first: 'shippingCity',
      wrongGovernorate: { delegation: 'La Marsa', governorate: 'Ariana', actualGovernorate: 'Tunis' },
    })
    expect(zoneEditInvalid(complete, wrong)).toBe(true)
    expect(zoneEditInvalid(wrong, wrong)).toBe(false)
    expect(zoneEditInvalid(complete, { ...complete, shippingCity: 'Sfax Ville' })).toBe(true)
    expect(zoneEditInvalid(complete, { ...complete, shippingCity: 'Cité inventée' })).toBe(true)
    expect(zoneEditInvalid(complete, { ...complete, shippingCity: 'Le Bardo' })).toBe(false)
    expect(zoneEditInvalid(complete, { ...complete, shippingGov: 'Sfax', shippingCity: '' })).toBe(false)
  })

  it('customer text: empty parts dropped, never cut', () => {
    const long = 'Tunis, menzah 6 près de la pharmacie, 2ème étage, sonner deux fois chez Mme Ben Salah'
    expect(customerRawText(long)).toBe(long)
    expect(customerRawText(' Tunis , - , menzah 6 ; ')).toBe('Tunis, menzah 6')
    expect(customerRawText('  -  ')).toBeUndefined()
  })

  it('patch keeps only the changed, trimmed fields', () => {
    expect(addressPatch(complete, { ...complete, shippingAddress: ' 5 avenue  ' })).toEqual({ shippingAddress: '5 avenue' })
    expect(addressPatch(complete, complete)).toEqual({})
  })
})

describe('AddressCard', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('read mode: labelled block, street then « Délégation, Gouvernorat », no inputs', () => {
    mount(complete)
    expect($('address-card')!.textContent).toContain('address.title')
    expect($('address-line1')!.textContent).toBe('12 rue de Marseille, Lafayette')
    expect($('address-line2')!.textContent).toBe('La Marsa, Tunis')
    expect($('address-card')!.dataset.incomplete).toBeUndefined()
    expect(document.querySelector('input,select')).toBeNull()
  })

  it('one « Modifier » opens every field with a visible label; Esc cancels without saving', () => {
    const { onSave } = mount(complete)
    act(() => buttonByText('address.edit').click())
    const labels = [...document.querySelectorAll('label')].map((l) => l.textContent)
    expect(labels.some((l) => l?.includes('address.governorate'))).toBe(true)
    expect(labels.some((l) => l?.includes('address.delegation'))).toBe(true)
    expect(labels.some((l) => l?.includes('address.street'))).toBe(true)
    const street = $('address-street') as HTMLInputElement
    type(street, 'Autre')
    key(street, 'Escape')
    expect(onSave).not.toHaveBeenCalled()
    expect($('address-line1')!.textContent).toBe('12 rue de Marseille, Lafayette')
  })

  it('submit (Enter) saves only the changed fields', async () => {
    const { onSave } = mount(complete)
    act(() => buttonByText('address.edit').click())
    type($('address-street') as HTMLInputElement, '5 avenue Habib Bourguiba')
    await submit()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({ shippingAddress: '5 avenue Habib Bourguiba' })
    expect($('address-fields')).toBeNull()
  })

  it('délégation list is filtered by the gouvernorat and typed text never becomes the value', async () => {
    const { onSave } = mount(complete)
    act(() => buttonByText('address.edit').click())
    act(() => combo().focus())
    type(combo(), 'mars')
    expect(options()).toEqual(['La Marsa'])
    type(combo(), 'sfax')
    expect(options()).toEqual([])
    key(combo(), 'Escape')
    expect(combo().value).toBe('La Marsa')

    type(combo(), 'bab')
    key(combo(), 'ArrowDown')
    key(combo(), 'Enter')
    expect(combo().value).toMatch(/^Bab /)
    await submit()
    expect(onSave.mock.calls[0][0].shippingCity).toMatch(/^Bab /)
  })

  it('changing the gouvernorat drops a délégation of another one', async () => {
    const { onSave } = mount(complete)
    act(() => buttonByText('address.edit').click())
    pickGov('Sfax')
    expect(combo().value).toBe('')
    await submit()
    expect(onSave).toHaveBeenCalledWith({ shippingGov: 'Sfax', shippingCity: '' })
  })

  it('order drawer: missing délégation stays closed, warning row + Compléter opens the editor', () => {
    const onSave = vi.fn<(patch: Partial<AddressValue>) => void>()
    const host = document.createElement('div')
    document.body.appendChild(host)
    act(() => {
      createRoot(host).render(
        <AddressCard
          value={{ ...complete, shippingCity: '' }}
          onSave={onSave}
          requireDelegation
          autoOpenMissing={false}
        />,
      )
    })
    expect($('address-card')!.dataset.incomplete).toBe('true')
    expect($('address-missing')!.textContent).toContain('address.missing.delegation')
    expect($('address-fields')).toBeNull()
    act(() => ($('address-complete') as HTMLButtonElement).click())
    expect($('address-fields')).not.toBeNull()
  })

  it('missing délégation (required) → orange card, editor already open on the délégation', () => {
    mount({ ...complete, shippingCity: '' })
    expect($('address-card')!.dataset.incomplete).toBe('true')
    expect($('address-missing')!.textContent).toContain('address.missing.delegation')
    expect(document.activeElement).toBe(combo())
  })

  it('saving a gouvernorat change that leaves the délégation empty keeps the editor on the délégation', async () => {
    mount(complete)
    act(() => buttonByText('address.edit').click())
    pickGov('Ariana')
    await submit()
    expect($('address-fields')).not.toBeNull()
    expect(document.activeElement).toBe(combo())
  })

  it('missing gouvernorat → orange card, editor already open on the gouvernorat combobox, délégation list filtered by it', () => {
    mount({ ...complete, shippingGov: '', shippingCity: '' })
    expect($('address-card')!.dataset.incomplete).toBe('true')
    expect($('address-missing')!.textContent).toContain('address.missing.governorate')
    expect(document.activeElement).toBe(govCombo())
    pickGov('Ariana')
    act(() => combo().focus())
    type(combo(), 'Marsa')
    expect(options()).not.toContain('La Marsa')
  })

  it('missing street is not a warning: the card stays complete and the editor stays closed', () => {
    mount({ ...complete, shippingAddress: '' }, { requireDelegation: false })
    expect($('address-card')!.dataset.incomplete).toBeUndefined()
    expect($('address-missing')).toBeNull()
    expect($('address-fields')).toBeNull()
    expect($('address-line1')!.textContent).toBe('')
  })

  it('délégation of another gouvernorat → red message naming the right one, even when not required', () => {
    mount({ ...complete, shippingGov: 'Ariana', shippingCity: 'La Marsa' }, { requireDelegation: false })
    expect($('address-card')!.dataset.incomplete).toBe('true')
    expect($('address-missing')!.textContent).toContain('address.wrongGovernorate|delegation=La Marsa,actual=Tunis,governorate=Ariana')
    expect($('address-wrong-governorate')).not.toBeNull()
  })

  it('a typed délégation outside the list of the gouvernorat cannot be saved', async () => {
    const { onSave } = mount(complete)
    act(() => buttonByText('address.edit').click())
    pickGov('Ariana')
    await submit()
    expect(onSave).toHaveBeenCalledWith({ shippingGov: 'Ariana', shippingCity: '' })
  })

  it('read mode with details: « Rue · Repère », « Localité, Délégation, Gouvernorat · Code postal », customer text under', () => {
    mount(
      { ...complete, shippingLandmark: 'face à la poste', shippingLocality: 'Marsa Plage', shippingZip: '2070' },
      { customerRaw: 'rue marseille lafayette, marsa, 2070' },
    )
    expect($('address-line1')!.textContent).toBe('12 rue de Marseille, Lafayette — face à la poste')
    expect($('address-line2')!.textContent).toBe('Marsa Plage, La Marsa, Tunis · 2070')
    expect($('address-raw')!.textContent).toBe('address.customerRaw|value=rue marseille lafayette, marsa, 2070')
  })

  it('edit: localité, code postal and repère are labelled and optional; a code postal keeps 4 digits only', async () => {
    const { onSave } = mount(complete)
    act(() => buttonByText('address.edit').click())
    const labels = [...document.querySelectorAll('label')].map((l) => l.textContent ?? '')
    for (const k of ['address.locality', 'address.zip', 'address.landmark']) {
      expect(labels.some((l) => l.includes(k) && l.includes('address.optional'))).toBe(true)
    }
    type($('address-zip') as HTMLInputElement, '20a7')
    expect(($('address-zip') as HTMLInputElement).value).toBe('207')
    await submit()
    expect(onSave).not.toHaveBeenCalled()
    type($('address-zip') as HTMLInputElement, '2070')
    type($('address-landmark') as HTMLInputElement, ' face à la poste ')
    await submit()
    expect(onSave).toHaveBeenCalledWith({ shippingZip: '2070', shippingLandmark: 'face à la poste' })
  })

  it('délégation not required: an empty one is not an issue', () => {
    mount({ ...complete, shippingCity: '' }, { requireDelegation: false })
    expect($('address-card')!.dataset.incomplete).toBeUndefined()
    expect($('address-fields')).toBeNull()
  })
})

describe('savableAddressPatch', () => {
  it('keeps a pair outside the list, and a bad code postal, in the draft; the rest is savable', () => {
    const after = { ...complete, shippingGov: 'Ariana', shippingCity: 'La Marsa', shippingAddress: '5 rue', shippingZip: '20' }
    expect(savableAddressPatch(complete, after)).toEqual({ patch: { shippingAddress: '5 rue' }, held: true })
  })

  it('a new gouvernorat with its délégation still to pick is savable (as the server accepts it)', () => {
    const after = { ...complete, shippingGov: 'Sfax', shippingCity: '' }
    expect(savableAddressPatch(complete, after)).toEqual({ patch: { shippingGov: 'Sfax', shippingCity: '' }, held: false })
  })

  it('a complete pair of the list is savable', () => {
    const after = { ...complete, shippingGov: 'Ariana', shippingCity: 'Ariana Ville' }
    expect(savableAddressPatch(complete, after)).toEqual({
      patch: { shippingGov: 'Ariana', shippingCity: 'Ariana Ville' },
      held: false,
    })
  })
})

describe('CustomerAddressBlock', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('name, badges and phone 2 share one line above the address card', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    act(() => {
      createRoot(host).render(
        <CustomerAddressBlock
          order={{ id: 'ord_test', customerName: 'Sami Ben Ali', phone2: '+21620111222', history: { count: 0 }, ...complete }}
          requireDelegation
          onSave={vi.fn()}
        />,
      )
    })
    const row = $('customer-block')!.firstElementChild!
    expect(row.textContent).toContain('Sami Ben Ali')
    expect(row.textContent).toContain('confirmationQueue.customer.new')
    expect(row.textContent).toContain('+21620111222')
    expect($('address-card')).not.toBeNull()
  })
})
