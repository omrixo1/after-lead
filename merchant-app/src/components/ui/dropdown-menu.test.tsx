// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function renderOpen(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => {
    root.render(
      <DropdownMenu open>
        <DropdownMenuTrigger>open</DropdownMenuTrigger>
        {node}
      </DropdownMenu>,
    )
  })
  return root
}

function menuTexts(): string[] {
  const content = document.querySelector('[data-slot="dropdown-menu-content"]')
  return [...(content?.children ?? [])].map((el) =>
    el.getAttribute('data-slot') === 'dropdown-menu-separator' ? '—' : (el.textContent ?? ''),
  )
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('DropdownMenuContent', () => {
  it('moves top-level destructive items to a bottom section behind one separator', () => {
    renderOpen(
      <DropdownMenuContent>
        <DropdownMenuItem>Edit</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
        <DropdownMenuItem>Duplicate</DropdownMenuItem>
      </DropdownMenuContent>,
    )
    expect(menuTexts()).toEqual(['Edit', '—', 'Duplicate', '—', 'Delete'])
  })

  it('keeps menus without destructive items untouched and without search', () => {
    renderOpen(
      <DropdownMenuContent>
        <DropdownMenuItem>One</DropdownMenuItem>
        <DropdownMenuItem>Two</DropdownMenuItem>
      </DropdownMenuContent>,
    )
    expect(menuTexts()).toEqual(['One', 'Two'])
    expect(document.querySelector('[data-slot="dropdown-menu-content"] input')).toBeNull()
  })

  it('shows a search box above 8 items and filters by item text', () => {
    const labels = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India']
    renderOpen(
      <DropdownMenuContent>
        {labels.map((l) => (
          <DropdownMenuItem key={l}>{l}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>,
    )
    const input = document.querySelector<HTMLInputElement>('[data-slot="dropdown-menu-content"] input[type="search"]')
    expect(input).not.toBeNull()
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'hot')
      input!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const items = [...document.querySelectorAll('[data-slot="dropdown-menu-item"]')].map((el) => el.textContent)
    expect(items).toEqual(['Hotel'])
  })
})
