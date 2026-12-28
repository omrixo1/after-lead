// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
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
    fetchGeoCarrierCoverage: vi.fn(async () => ({ carrier: null })),
  }
})

import type { AddressValue } from '@/components/address/address-model'
import { loadClientGeo } from '@/lib/load-client-geo'
import { Button } from '@/components/ui/button'
import { CustomerAddressBlock } from './CustomerAddressBlock'
import { useConfirmationAddress } from './confirmation-address'

/** #1063 of `vea`: gouvernorat set, délégation missing. */
const order = {
  id: 'ord_1063',
  externalNumber: '1063',
  customerName: 'Mohamed',
  history: { count: 0 },
  shippingGov: 'Tunis',
  shippingCity: '',
  shippingAddress: '10 rue',
  shippingLocality: '',
  shippingLandmark: '',
  shippingZip: '',
}

/** The confirmation card as the page wires it: the address card, then « Confirmer » = save unsaved edits → outcome. */
function Card(props: {
  save: (patch: Partial<AddressValue>) => Promise<unknown>
  submit: () => void
}) {
  const { zoneMissing, addressUnsaved, onDraftChange, onUnsavedChange, flushAddressDraft } = useConfirmationAddress(order)
  return (
    <>
      <CustomerAddressBlock
        layout="confirmation"
        order={order}
        requireDelegation
        onSave={props.save}
        onDraftChange={onDraftChange}
        onUnsavedChange={onUnsavedChange}
      />
      <Button
        type="button"
        data-testid="confirm-outcome"
        disabled={zoneMissing || addressUnsaved}
        onClick={async () => {
          if (await flushAddressDraft(order, props.save)) props.submit()
        }}
      >
        confirm
      </Button>
    </>
  )
}

const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
/** Type a délégation (or localité) and pick the first result with Enter. */
async function pickPlace(text: string) {
  const input = $('address-deleg-input') as HTMLInputElement
  act(() => input.focus())
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    await loadClientGeo()
  })
  await wait(0)
  await act(async () => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
}
function mount(save: (patch: Partial<AddressValue>) => Promise<unknown>) {
  const submit = vi.fn()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  act(() =>
    createRoot(host).render(
      <QueryClientProvider client={client}>
        <Card save={save} submit={submit} />
      </QueryClientProvider>,
    ),
  )
  return { submit, confirm: () => $('confirm-outcome') as HTMLButtonElement }
}

describe('confirmation address: the card as the agent sees it decides Confirmer', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    vi.useRealTimers()
    await loadClientGeo()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('pick a place → Confirmer stays blocked until Enregistrer; the header says the address is unsaved', async () => {
    const save = vi.fn(async () => undefined)
    const { confirm } = mount(save)
    expect(confirm().disabled).toBe(true)
    expect($('address-status')!.dataset.status).toBe('delegation')
    await pickPlace('la marsa')
    expect($('address-status')!.dataset.status).toBe('complete')
    expect($('address-unsaved')!.textContent).toBe('address.unsaved')
    expect(confirm().disabled).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('Enregistrer then Confirmer: the address is saved, then the outcome is sent', async () => {
    const calls: string[] = []
    const save = vi.fn(async (patch: Partial<AddressValue>) => {
      calls.push(`save:${JSON.stringify(patch)}`)
    })
    const { confirm, submit } = mount(save)
    submit.mockImplementation(() => calls.push('outcome'))
    await pickPlace('la marsa')
    await act(async () => $('address-save')!.click())
    await wait(0)
    expect(confirm().disabled).toBe(false)
    await act(async () => confirm().click())
    expect(calls[0]).toMatch(/^save:/)
    expect(calls.at(-1)).toBe('outcome')
    expect(JSON.parse(calls[0].slice(5))).toEqual(expect.objectContaining({ shippingCity: 'La Marsa' }))
  })

  it('a failed Enregistrer keeps edit mode and sends no outcome', async () => {
    const save = vi.fn(async () => {
      throw new Error('400')
    })
    const { confirm, submit } = mount(save)
    await pickPlace('la marsa')
    await act(async () => $('address-save')!.click())
    await wait(0)
    expect(save).toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
    expect(confirm().disabled).toBe(true)
    expect($('address-status')!.dataset.status).toBe('complete')
    expect($('address-deleg-input')).not.toBeNull()
  })
})
