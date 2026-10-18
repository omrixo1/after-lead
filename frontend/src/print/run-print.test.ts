/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildSampleLabelPayload } from './sample-label'
import {
  cleanupPrintIframe,
  printHtmlDocument,
  printLabelsPayload,
} from './run-print'

describe('printHtmlDocument (iframe)', () => {
  afterEach(() => {
    cleanupPrintIframe()
    vi.restoreAllMocks()
  })

  it('appelle contentWindow.print() en < 2s et ne laisse pas erp-print-root', async () => {
    const print = vi.fn()
    const focus = vi.fn()

    const origCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag)
      if (tag.toLowerCase() === 'iframe') {
        Object.defineProperty(el, 'contentWindow', {
          configurable: true,
          get: () => ({
            print,
            focus,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          }),
        })
        Object.defineProperty(el, 'contentDocument', {
          configurable: true,
          get: () => ({
            readyState: 'complete',
            fonts: { ready: Promise.resolve() },
          }),
        })
        // Déclenche load après srcdoc
        const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc')
        Object.defineProperty(el, 'srcdoc', {
          set(v: string) {
            if (desc?.set) desc.set.call(el, v)
            else (el as HTMLIFrameElement).setAttribute('srcdoc', v)
            queueMicrotask(() => el.dispatchEvent(new Event('load')))
          },
          get() {
            return desc?.get ? desc.get.call(el) : (el as HTMLIFrameElement).getAttribute('srcdoc')
          },
        })
      }
      return el
    })

    const t0 = Date.now()
    await printHtmlDocument('<!DOCTYPE html><html><body>x</body></html>')
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(print).toHaveBeenCalledTimes(1)
    expect(focus).toHaveBeenCalled()
    expect(document.getElementById('erp-print-root')).toBeNull()
  })

  it('printLabelsPayload génère le HTML puis print()', async () => {
    const print = vi.fn()
    const focus = vi.fn()
    const origCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag)
      if (tag.toLowerCase() === 'iframe') {
        Object.defineProperty(el, 'contentWindow', {
          configurable: true,
          get: () => ({
            print,
            focus,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          }),
        })
        Object.defineProperty(el, 'contentDocument', {
          configurable: true,
          get: () => ({
            readyState: 'complete',
            fonts: { ready: Promise.resolve() },
          }),
        })
        Object.defineProperty(el, 'srcdoc', {
          set() {
            queueMicrotask(() => el.dispatchEvent(new Event('load')))
          },
          get: () => '',
        })
      }
      return el
    })

    const data = buildSampleLabelPayload({
      senderName: 'S',
      senderPhone: '98',
      senderAddress: 'A',
      senderMf: '',
    })
    const started = Date.now()
    await printLabelsPayload(data)
    expect(Date.now() - started).toBeLessThan(2000)
    expect(print).toHaveBeenCalled()
  })
})
