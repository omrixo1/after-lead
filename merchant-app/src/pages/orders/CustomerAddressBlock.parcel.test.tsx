// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'

import { CustomerAddressBlock } from './CustomerAddressBlock'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const order = {
  customerName: 'Sami Ben Ali',
  id: 'o1',
  externalNumber: '#1031',
  shippingAddress: '10 rue Test',
  shippingGov: 'Tunis',
  shippingCity: 'La Marsa',
  history: { count: 0 },
}

function render(parcelBadge: { ready: boolean; label: string; title?: string } | null) {
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <CustomerAddressBlock
        layout="confirmation"
        order={order}
        requireDelegation
        onSave={() => undefined}
        statusLabel="À confirmer"
        parcelBadge={parcelBadge}
      />,
    )
  })
  return host.querySelector('[data-testid="parcel-badge"]')
}

describe('CustomerAddressBlock — parcel badge on the confirmation card', () => {
  it('shows « Colis prêt ✓ » in green when a ready bag exists', () => {
    const badge = render({ ready: true, label: 'Colis prêt ✓' })
    expect(badge?.textContent).toBe('Colis prêt ✓')
    expect(badge?.getAttribute('data-variant')).toBe('success')
  })

  it('shows « Aucun colis prêt » in orange, with the reason as tooltip', () => {
    const badge = render({ ready: false, label: 'Aucun colis prêt', title: 'Aucun colis prêt (x2) — confirmation bloquée' })
    expect(badge?.textContent).toBe('Aucun colis prêt')
    expect(badge?.getAttribute('data-variant')).toBe('warning')
    expect(badge?.getAttribute('title')).toBe('Aucun colis prêt (x2) — confirmation bloquée')
  })

  it('shows nothing outside parcel mode', () => {
    expect(render(null)).toBeNull()
  })
})
