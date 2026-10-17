import { describe, expect, it, vi } from 'vitest'

import { releaseHtml5Scanner, type Html5ScannerHandle } from './html5-qr-camera'

const NOT_STARTED = 1
const SCANNING = 2
const PAUSED = 3

function fake(state: number): Html5ScannerHandle & { stop: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> } {
  let current = state
  const stop = vi.fn(async () => {
    if (current !== SCANNING && current !== PAUSED) {
      throw 'Cannot stop, scanner is not running or paused.'
    }
    current = NOT_STARTED
  })
  const clear = vi.fn(() => {
    if (current === SCANNING || current === PAUSED) {
      throw 'Cannot clear while scan is ongoing, close it first.'
    }
  })
  return {
    getState: () => current,
    stop,
    clear,
  }
}

describe('releaseHtml5Scanner', () => {
  it('ne touche pas un scanner jamais démarré', async () => {
    const scanner = fake(NOT_STARTED)
    await releaseHtml5Scanner(scanner)
    expect(scanner.stop).not.toHaveBeenCalled()
    expect(scanner.clear).not.toHaveBeenCalled()
  })

  it('stop puis clear en SCANNING', async () => {
    const scanner = fake(SCANNING)
    await releaseHtml5Scanner(scanner)
    expect(scanner.stop).toHaveBeenCalledOnce()
    expect(scanner.clear).toHaveBeenCalledOnce()
  })

  it('stop puis clear en PAUSED', async () => {
    const scanner = fake(PAUSED)
    await releaseHtml5Scanner(scanner)
    expect(scanner.stop).toHaveBeenCalledOnce()
    expect(scanner.clear).toHaveBeenCalledOnce()
  })

  it('reste silencieux si stop lève, et un second appel est sans effet', async () => {
    const scanner = fake(SCANNING)
    scanner.stop.mockRejectedValueOnce('Cannot stop, scanner is not running or paused.')
    await expect(releaseHtml5Scanner(scanner)).resolves.toBeUndefined()
    await expect(releaseHtml5Scanner(scanner)).resolves.toBeUndefined()
  })

  it('ignore un handle null', async () => {
    await expect(releaseHtml5Scanner(null)).resolves.toBeUndefined()
  })
})
