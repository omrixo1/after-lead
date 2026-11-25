// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { WmsRouteGuard } from '@/components/layout/WmsRouteGuard'

const settingsQuery = vi.hoisted(() => ({
  current: { data: undefined, isError: false } as { data?: unknown; isError: boolean },
}))

vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 't' }) }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({ tenantId: 'x' }) }))
vi.mock('@/lib/config-queries', () => ({ useInventorySettingsQuery: () => settingsQuery.current }))
vi.mock('@/pages/wms/WmsDisabledPage', () => ({ WmsDisabledPage: () => <p>wms-disabled</p> }))
vi.mock('@/components/skeletons/page-skeletons', () => ({
  TabbedWorkspaceSkeleton: () => <p>skeleton</p>,
  withPagePad: (node: unknown) => node,
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function renderAt(path: string) {
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<WmsRouteGuard />}>
            <Route path="/app/wms/putaway/:taskId" element={<p>putaway-page</p>} />
            <Route path="/app/wms/pick/:taskId" element={<p>pick-page</p>} />
            <Route path="/app/wms/reception" element={<p>reception-page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
  })
  return host.textContent
}

describe('WmsRouteGuard', () => {
  it('locations off: a structure deep link never mounts the page', () => {
    settingsQuery.current = { data: { wmsEnabled: false }, isError: false }
    expect(renderAt('/app/wms/putaway/t1')).toBe('wms-disabled')
  })

  it('locations off: picking stays reachable', () => {
    settingsQuery.current = { data: { wmsEnabled: false }, isError: false }
    expect(renderAt('/app/wms/pick/t1')).toBe('pick-page')
  })

  it('locations off: reception stays reachable', () => {
    settingsQuery.current = { data: { wmsEnabled: false }, isError: false }
    expect(renderAt('/app/wms/reception')).toBe('reception-page')
  })

  it('WMS on: renders the route', () => {
    settingsQuery.current = { data: { wmsEnabled: true }, isError: false }
    expect(renderAt('/app/wms/reception')).toBe('reception-page')
  })

  it('settings still loading: page skeleton, not the page', () => {
    settingsQuery.current = { data: undefined, isError: false }
    expect(renderAt('/app/wms/reception')).toBe('skeleton')
  })

  it('settings failed: lets the page show its own error instead of spinning', () => {
    settingsQuery.current = { data: undefined, isError: true }
    expect(renderAt('/app/wms/reception')).toBe('reception-page')
  })
})
