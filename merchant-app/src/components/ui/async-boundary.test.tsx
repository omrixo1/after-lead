// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AsyncBoundary } from '@afterlead/ui'

let host: HTMLDivElement
let root: Root

function render(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
}

function boundary(loading: boolean, error?: unknown, onRetry?: () => void) {
  return (
    <AsyncBoundary
      loading={loading}
      error={error}
      onRetry={onRetry}
      skeleton={<div data-testid="skel">Chargement…</div>}
    >
      <div data-testid="content">Contenu</div>
    </AsyncBoundary>
  )
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('AsyncBoundary — règles de timing', () => {
  it('chargement rapide (< 250 ms) : aucun skeleton, contenu direct', () => {
    render(boundary(true))
    advance(200)
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    render(boundary(false))
    expect(host.querySelector('[data-testid="content"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
  })

  it('chargement lent : skeleton après 250 ms, gardé au moins 300 ms', () => {
    render(boundary(true))
    advance(249)
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    advance(1)
    expect(host.querySelector('[data-testid="skel"]')).not.toBeNull()
    // Fin du chargement à 300 ms : le skeleton (affiché à 250 ms) reste jusqu’à 550 ms.
    advance(50)
    render(boundary(false))
    advance(249)
    expect(host.querySelector('[data-testid="skel"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="content"]')).toBeNull()
    advance(1)
    expect(host.querySelector('[data-testid="content"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
  })

  it('erreur : état d’erreur avec bouton Réessayer, pas de skeleton', () => {
    const onRetry = vi.fn()
    render(boundary(true, new Error('boom'), onRetry))
    const alert = host.querySelector('[role="alert"]')
    expect(alert).not.toBeNull()
    expect(alert?.textContent).toContain('Impossible de charger')
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Réessayer'))
    expect(btn).toBeTruthy()
    btn!.click()
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('timeout 10 s : le skeleton est remplacé par l’état d’erreur', () => {
    render(boundary(true, undefined, () => {}))
    advance(250)
    expect(host.querySelector('[data-testid="skel"]')).not.toBeNull()
    advance(9_749)
    expect(host.querySelector('[role="alert"]')).toBeNull()
    advance(1)
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
  })

  it('re-chargement : contenu conservé + spinner, pas de retour au skeleton', () => {
    render(boundary(true))
    advance(600)
    render(boundary(false))
    expect(host.querySelector('[data-testid="content"]')).not.toBeNull()
    render(boundary(true))
    advance(500)
    expect(host.querySelector('[data-testid="content"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    expect(host.querySelector('.animate-spin')).not.toBeNull()
  })

  it('transition : le contenu reçoit la classe de fondu 150 ms', () => {
    render(boundary(true))
    advance(600)
    render(boundary(false))
    expect(host.querySelector('.async-boundary-enter')).not.toBeNull()
  })
})
