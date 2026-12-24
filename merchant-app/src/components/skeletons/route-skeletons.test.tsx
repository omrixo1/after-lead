// @vitest-environment happy-dom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { RouteSkeleton } from '@/components/skeletons/route-skeletons'
import { TooltipProvider } from '@/components/ui/tooltip'

let host: HTMLDivElement
let root: Root

function wrap(node: ReactNode) {
  return <TooltipProvider delayDuration={0}>{node}</TooltipProvider>
}

function paint(pathname: string, search = '') {
  act(() => {
    root.render(wrap(<RouteSkeleton pathname={pathname} search={search} />))
  })
  return host.innerHTML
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

describe('RouteSkeleton', () => {
  it.each([
    '/app',
    '/app/orders',
    '/app/orders/confirmation',
    '/app/orders/expedition',
    '/app/orders/expedition/lots/x',
    '/app/analytics',
    '/app/finance',
    '/app/settings/compte',
    '/app/wms/preparation',
    '/app/wms/colis-prets',
    '/app/wms/move',
    '/app/products',
    '/app/orders/returns',
  ])('%s paints a busy frame with skeleton bars (never an empty panel)', (path) => {
    paint(path)
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(host.querySelectorAll('.skeleton-bar').length).toBeGreaterThan(5)
  })

  it('each main page gets its own frame', () => {
    const shapes = ['/app', '/app/orders', '/app/orders/expedition', '/app/analytics', '/app/finance'].map((p) =>
      paint(p),
    )
    expect(new Set(shapes).size).toBe(shapes.length)
  })

  it('Accueil keeps the chart plot blocks; Analytique uses one report-shaped frame for every tab', () => {
    paint('/app')
    expect(host.querySelectorAll('.skeleton-block').length).toBe(3)
    const hub = paint('/app/analytics')
    const report = paint('/app/analytics', '?tab=orders')
    // One shared Analytique chrome (header + tabs + report body) — tab does not change the frame.
    expect(report).toBe(hub)
    expect(host.querySelectorAll('.skeleton-block').length).toBeGreaterThanOrEqual(1)
  })

  it('ignores a trailing slash', () => {
    expect(paint('/app/orders/')).toBe(paint('/app/orders'))
  })
})
