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

import type { AddressValue } from '@/components/address/address-model'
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
  const { zoneMissing, onDraftChange, flushAddressDraft } = useConfirmationAddress(order)
  return (
    <>
      <CustomerAddressBlock
        layout="confirmation"
        order={order}
        requireDelegation
        onSave={props.save}
        onDraftChange={onDraftChange}
      />
      <Button
        type="button"
        data-testid="confirm-outcome"
        disabled={zoneMissing}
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
const combo = () => $('address-deleg')!.querySelector<HTMLInputElement>('[role="combobox"]')!
function pickDelegation(text: string) {
  const input = combo()
  act(() => input.focus())
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  for (const k of ['ArrowDown', 'Enter']) {
    act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
  }
}
function mount(save: (patch: Partial<AddressValue>) => Promise<unknown>) {
  const submit = vi.fn()
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => createRoot(host).render(<Card save={save} submit={submit} />))
  return { submit, confirm: () => $('confirm-outcome') as HTMLButtonElement }
}

describe('confirmation address: the card as the agent sees it decides Confirmer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('pick a délégation → Confirmer enabled at once, without saving first', () => {
    const save = vi.fn(async () => undefined)
    const { confirm } = mount(save)
    expect(confirm().disabled).toBe(true)
    pickDelegation('mars')
    expect(confirm().disabled).toBe(false)
    expect($('address-delegation-banner')).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })

  it('Confirmer with an unsaved délégation saves the address first, then sends the outcome', async () => {
    const calls: string[] = []
    const save = vi.fn(async (patch: Partial<AddressValue>) => {
      calls.push(`save:${JSON.stringify(patch)}`)
    })
    const { confirm, submit } = mount(save)
    submit.mockImplementation(() => calls.push('outcome'))
    pickDelegation('mars')
    await act(async () => confirm().click())
    expect(calls).toEqual(['save:{"shippingCity":"La Marsa"}', 'outcome'])
  })

  it('a failed address save sends no outcome (the edit stays on the card)', async () => {
    const save = vi.fn(async () => {
      throw new Error('400')
    })
    const { confirm, submit } = mount(save)
    pickDelegation('mars')
    await act(async () => confirm().click())
    expect(save).toHaveBeenCalledTimes(1)
    expect(submit).not.toHaveBeenCalled()
    expect(combo().value).toBe('La Marsa')
  })
})
