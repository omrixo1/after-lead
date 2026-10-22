// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { Save } from 'lucide-react'

import { Button, IconButton } from './button'

function render(node: React.ReactNode): HTMLElement {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => {
    root.render(node)
  })
  return host
}

describe('Button universel', () => {
  it('résout les alias legacy vers les variantes canoniques', () => {
    const host = render(
      <>
        <Button variant="default">A</Button>
        <Button variant="outline">B</Button>
        <Button>C</Button>
      </>,
    )
    const [a, b, c] = host.querySelectorAll('button')
    expect(a.dataset.variant).toBe('primary')
    expect(b.dataset.variant).toBe('secondary')
    expect(c.dataset.variant).toBe('primary')
  })

  it('défaut = primary taille md (36 px)', () => {
    const host = render(<Button>Enregistrer</Button>)
    const btn = host.querySelector('button')!
    expect(btn.dataset.size).toBe('md')
    expect(btn.className).toContain('h-9')
  })

  it('loading : spinner, aria-busy, bouton désactivé, libellé conservé', () => {
    const host = render(
      <Button loading>
        <Save /> Envoyer
      </Button>,
    )
    const btn = host.querySelector('button')!
    expect(btn.getAttribute('aria-busy')).toBe('true')
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    expect(btn.textContent).toContain('Envoyer')
    expect(btn.querySelector('.animate-spin')).not.toBeNull()
    expect(btn.dataset.loading).toBe('true')
  })

  it('disabledReason enveloppe le bouton désactivé avec le motif en title', () => {
    const host = render(
      <Button disabled disabledReason="Commande déjà expédiée">
        Expédier
      </Button>,
    )
    const wrap = host.querySelector('span[title]')!
    expect(wrap).not.toBeNull()
    expect(wrap.getAttribute('title')).toBe('Commande déjà expédiée')
    expect(wrap.querySelector('button')).not.toBeNull()
  })

  it('IconButton exige un label accessible et porte le tooltip', () => {
    const host = render(<IconButton icon={<Save />} label="Enregistrer" />)
    const btn = host.querySelector('button')!
    expect(btn.getAttribute('aria-label')).toBe('Enregistrer')
    expect(btn.getAttribute('title')).toBe('Enregistrer')
    expect(btn.dataset.size).toBe('icon')
  })
})
