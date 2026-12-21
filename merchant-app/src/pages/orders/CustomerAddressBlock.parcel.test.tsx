// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Root } from 'react-dom/client'

vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: null }) }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => null }))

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

let root: Root | null = null

function render(parcelBadge: { ready: boolean; label: string; title?: string } | null) {
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <CustomerAddressBlock
          layout="confirmation"
          order={order}
          requireDelegation
          onSave={() => undefined}
          statusLabel="À confirmer"
          parcelBadge={parcelBadge}
        />
      </QueryClientProvider>,
    )
  })
  return host.querySelector('[data-testid="parcel-badge"]')
}

describe('CustomerAddressBlock — parcel badge on the confirmation card', () => {
  afterEach(() => {
    act(() => {
      root?.unmount()
    })
    root = null
  })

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
