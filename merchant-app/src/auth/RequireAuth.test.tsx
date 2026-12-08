// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  value: { status: 'authenticated', bootstrapping: false, user: null as unknown },
}))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => auth.value }))
vi.mock('@/components/layout/WorkspaceSwitchOverlay', () => ({
  WorkspaceColdBootSkeleton: () => <div data-testid="boot" />,
}))
vi.mock('@/lib/workspace-switch-state', () => ({ isWorkspaceSwitchInFlight: () => false }))

import { RequireAuth } from '@/auth/RequireAuth'

let host: HTMLDivElement
let root: Root

function renderAt(path: string) {
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/app/orders" element={<div data-testid="page" />} />
          </Route>
          <Route path="/login" element={<div data-testid="login" />} />
        </Routes>
      </MemoryRouter>,
    )
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('RequireAuth', () => {
  it('renders the page from the cached session while /auth/me is still loading', () => {
    auth.value = { status: 'authenticated', bootstrapping: true, user: { id: 'u1', tenantId: 't1' } }
    renderAt('/app/orders')
    expect(host.querySelector('[data-testid="page"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="boot"]')).toBeNull()
  })

  it('shows the cold-boot shell only while the session is unknown', () => {
    auth.value = { status: 'authenticated', bootstrapping: true, user: null }
    renderAt('/app/orders')
    expect(host.querySelector('[data-testid="boot"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="page"]')).toBeNull()
  })

  it('keeps the cold-boot shell while status is loading (cookie refresh in flight)', () => {
    auth.value = { status: 'loading', bootstrapping: true, user: null }
    renderAt('/app/orders')
    expect(host.querySelector('[data-testid="boot"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="login"]')).toBeNull()
  })

  it('sends signed-out visitors to the login page', () => {
    auth.value = { status: 'unauthenticated', bootstrapping: false, user: null }
    renderAt('/app/orders')
    expect(host.querySelector('[data-testid="login"]')).not.toBeNull()
  })
})
