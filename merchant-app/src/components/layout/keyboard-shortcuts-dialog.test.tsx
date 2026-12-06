// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { KeyboardShortcutsHost } from '@/components/layout/keyboard-shortcuts-dialog'
import { claimHelpKey } from '@/lib/keyboard-shortcuts'

let host: HTMLDivElement
let root: Root

const dialog = () => document.body.querySelector('[role="dialog"]')

function press(target: EventTarget, init: KeyboardEventInit = {}) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true, ...init }))
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<KeyboardShortcutsHost />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('KeyboardShortcutsHost', () => {
  it('« ? » opens the shortcuts dialog from anywhere and toggles it', () => {
    expect(dialog()).toBeNull()
    press(document.body)
    expect(dialog()).not.toBeNull()
    expect(dialog()!.textContent).toContain('Raccourcis clavier')
    press(document.body)
    expect(dialog()).toBeNull()
  })

  it('stays a typed character inside fields', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    press(input)
    expect(dialog()).toBeNull()
    input.remove()
  })

  it('ignores ⌘/Ctrl combinations', () => {
    press(document.body, { metaKey: true })
    expect(dialog()).toBeNull()
  })

  it('yields to a page that owns its own « ? » help', () => {
    const release = claimHelpKey()
    press(document.body)
    expect(dialog()).toBeNull()
    release()
    press(document.body)
    expect(dialog()).not.toBeNull()
  })
})
