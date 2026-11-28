import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearToasts, dismissToast, getToasts, toast } from '@afterlead/ui'

describe('toast onClose (undo window of a removed product)', () => {
  afterEach(() => clearToasts())

  it('keeps the 6 s duration and fires onClose once when dismissed', () => {
    const onClose = vi.fn()
    const id = toast.success('removed', { durationMs: 6000, onClose })
    expect(getToasts()[0]!.durationMs).toBe(6000)
    dismissToast(id)
    dismissToast(id)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('fires when the toast is pushed out by newer ones or cleared', () => {
    const onClose = vi.fn()
    toast.success('a', { onClose })
    toast.error('b')
    toast.info('c')
    toast.warning('d')
    expect(onClose).toHaveBeenCalledTimes(1)
    const again = vi.fn()
    toast.success('e', { onClose: again })
    clearToasts()
    expect(again).toHaveBeenCalledTimes(1)
  })
})
