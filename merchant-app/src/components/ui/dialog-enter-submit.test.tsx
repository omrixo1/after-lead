// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@afterlead/ui'

function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => createRoot(host).render(node))
}

function pressEnter(el: Element, init: KeyboardEventInit = {}) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }))
  })
}

function TestDialog({
  onSubmit,
  disabled = false,
  field,
}: {
  onSubmit: () => void
  disabled?: boolean
  field?: React.ReactNode
}) {
  return (
    <Dialog open>
      <DialogContent>
        <DialogTitle>Title</DialogTitle>
        <DialogDescription>Description</DialogDescription>
        {field ?? <input data-testid="field" type="text" />}
        <DialogFooter>
          <Button variant="secondary">Cancel</Button>
          <Button disabled={disabled} onClick={onSubmit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const field = () => document.body.querySelector('[data-testid="field"]')!

afterEach(() => {
  document.body.innerHTML = ''
})

describe('Dialog: Enter submits', () => {
  it('Enter in a text field clicks the primary footer action', () => {
    const onSubmit = vi.fn()
    mount(<TestDialog onSubmit={onSubmit} />)
    pressEnter(field())
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('ignores a disabled primary, modifier keys and textareas', () => {
    const onSubmit = vi.fn()
    mount(<TestDialog onSubmit={onSubmit} disabled />)
    pressEnter(field())
    expect(onSubmit).not.toHaveBeenCalled()
    document.body.innerHTML = ''

    mount(<TestDialog onSubmit={onSubmit} />)
    pressEnter(field(), { shiftKey: true })
    expect(onSubmit).not.toHaveBeenCalled()
    document.body.innerHTML = ''

    mount(<TestDialog onSubmit={onSubmit} field={<textarea data-testid="field" />} />)
    pressEnter(field())
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('leaves fields that handle Enter themselves alone (scan / search pickers)', () => {
    const onSubmit = vi.fn()
    mount(
      <TestDialog
        onSubmit={onSubmit}
        field={
          <input
            data-testid="field"
            type="text"
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault()
            }}
          />
        }
      />,
    )
    pressEnter(field())
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
