// @vitest-environment happy-dom
import { act, lazy, Suspense, useContext, useLayoutEffect, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createMemoryRouter,
  Link,
  RouterProvider,
  UNSAFE_LocationContext,
  useLocation,
  useOutlet,
} from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { markNavCommitted, setNavTarget, usePendingLocation } from '@/lib/nav-pending'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let resolveSlow: (m: { default: () => ReactElement }) => void = () => {}
const SlowPage = lazy(
  () =>
    new Promise<{ default: () => ReactElement }>((resolve) => {
      resolveSlow = resolve
    }),
)

function Shell() {
  const location = useLocation()
  const outlet = useOutlet()
  const locationContext = useContext(UNSAFE_LocationContext)
  const pending = usePendingLocation()
  const navLocation = pending ?? location
  useLayoutEffect(() => {
    markNavCommitted(location.key)
  }, [location.key])
  return (
    <div>
      <UNSAFE_LocationContext.Provider value={{ ...locationContext, location: navLocation }}>
        <nav data-testid="active">{navLocation.pathname}</nav>
        <Link to="/slow">slow</Link>
      </UNSAFE_LocationContext.Provider>
      <Suspense fallback={null}>
        <div key={location.pathname} data-testid="page">
          {outlet}
        </div>
      </Suspense>
    </div>
  )
}

describe('navigation keeps the previous page', () => {
  it('old page stays while the next chunk loads; sidebar switches at once', async () => {
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <Shell />,
          children: [
            { index: true, element: <p>home page</p> },
            { path: 'slow', element: <SlowPage /> },
          ],
        },
      ],
      { initialEntries: ['/'] },
    )
    setNavTarget(router.state.location)
    router.subscribe((state) => setNavTarget(state.location))

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.textContent).toContain('home page')

    await act(async () => {
      void router.navigate('/slow')
    })
    expect(host.querySelector('[data-testid="active"]')?.textContent).toBe('/slow')
    expect(host.textContent).toContain('home page')

    await act(async () => resolveSlow({ default: () => <p>slow page</p> }))
    expect(host.textContent).toContain('slow page')
    expect(host.textContent).not.toContain('home page')
    act(() => root.unmount())
    host.remove()
  })
  it('cold boot: the first lazy page appears once its chunk resolves', async () => {
    let resolveHome: (m: { default: () => ReactElement }) => void = () => {}
    const LazyHome = lazy(
      () =>
        new Promise<{ default: () => ReactElement }>((resolve) => {
          resolveHome = resolve
        }),
    )
    const router = createMemoryRouter(
      [{ path: '/', element: <Shell />, children: [{ index: true, element: <LazyHome /> }] }],
      { initialEntries: ['/'] },
    )
    setNavTarget(router.state.location)
    router.subscribe((state) => setNavTarget(state.location))
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => root.render(<RouterProvider router={router} />))
    expect(host.textContent).not.toContain('home ready')
    await act(async () => resolveHome({ default: () => <p>home ready</p> }))
    expect(host.textContent).toContain('home ready')
    act(() => root.unmount())
    host.remove()
  })
})
