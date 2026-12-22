// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({ locale: 'fr', t: (key: string) => key }),
}))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({ tenantId: 't1', userId: 'u1' }) }))
vi.mock('@/lib/geo-api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/geo-api')>('@/lib/geo-api')
  return { ...actual, fetchGeoCarrierCoverage: vi.fn(async () => ({ carrier: null })) }
})

import { loadClientGeo } from '@/lib/load-client-geo'
import { ConfirmationAddressCard } from './ConfirmationAddressCard'
import { EMPTY_ADDRESS } from './address-model'

describe('délégation search timing', () => {
  it('keystroke to results stays under 50 ms once the reference chunk is loaded', async () => {
    await loadClientGeo()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <ConfirmationAddressCard
            value={{ ...EMPTY_ADDRESS, shippingAddress: 'Rue 1' }}
            onSave={async () => undefined}
            customerRaw="Tunis"
          />
        </QueryClientProvider>,
      )
    })
    const input = document.querySelector<HTMLInputElement>('[data-testid="address-deleg-input"]')!
    act(() => input.focus())
    const queries = ['me', 'men', 'menz', 'menzah', 'la marsa', '2091']
    const times: number[] = []
    for (const q of queries) {
      const t0 = performance.now()
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, q)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const options = document.querySelectorAll('[data-testid="address-deleg-option"]')
      times.push(performance.now() - t0)
      if (q !== '2091') expect(options.length).toBeGreaterThan(0)
    }
    const overlay = document.querySelector('[data-testid="address-search-overlay"]')
    expect(overlay).not.toBeNull()
    expect(overlay!.parentElement).toBe(document.body)
    expect(Math.max(...times)).toBeLessThan(50)
    act(() => root.unmount())
  })
})
