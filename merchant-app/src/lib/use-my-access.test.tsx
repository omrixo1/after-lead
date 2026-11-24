// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMyAccess } from '@/lib/use-my-access'

const fetchMyAccess = vi.hoisted(() => vi.fn())
const scope = vi.hoisted(() => ({ current: { userId: 'u1', tenantId: 't1' } as { userId: string; tenantId: string } | null }))

vi.mock('@/lib/team-api', () => ({ fetchMyAccess }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => scope.current }))
vi.mock('@/lib/config-queries', () => ({ CONFIG_GC_MS: 24 * 60 * 60_000 }))

let host: HTMLDivElement
let root: Root

function Probe({ label }: { label: string }) {
  const { loaded, can } = useMyAccess('token')
  return <p>{`${label}:${loaded ? 'loaded' : 'loading'}:${can('orders.view') ? 'yes' : 'no'}`}</p>
}

beforeEach(() => {
  fetchMyAccess.mockReset()
  scope.current = { userId: 'u1', tenantId: 't1' }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function mount(client: QueryClient, labels: string[]) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        {labels.map((l) => (
          <Probe key={l} label={l} />
        ))}
      </QueryClientProvider>,
    )
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
}

describe('useMyAccess', () => {
  it('shares one request between every component and across remounts', async () => {
    fetchMyAccess.mockResolvedValue({ isAdmin: false, permissions: ['orders.view'], viewAssignedOnly: false })
    const client = new QueryClient()
    await mount(client, ['a', 'b', 'c'])
    expect(host.textContent).toBe('a:loaded:yesb:loaded:yesc:loaded:yes')
    await act(async () => root.unmount())
    root = createRoot(host)
    await mount(client, ['d'])
    expect(fetchMyAccess).toHaveBeenCalledTimes(1)
  })

  it('stays permissive (nothing hidden) when the request fails', async () => {
    fetchMyAccess.mockRejectedValue(new Error('down'))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await mount(client, ['a'])
    expect(host.textContent).toBe('a:loaded:yes')
  })

  it('does not request until the tenant/user scope is known', async () => {
    scope.current = null
    await mount(new QueryClient(), ['a'])
    expect(fetchMyAccess).not.toHaveBeenCalled()
  })
})
