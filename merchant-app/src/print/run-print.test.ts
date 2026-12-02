/**
 * @vitest-environment happy-dom
 */
import { toast } from '@afterlead/ui'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { printAfterPrepare, printLabelsFromClick } from '@/lib/shipping-api'
import { buildSampleLabelPayload } from './sample-label'
import {
  cleanupPrintIframe,
  countPrintPages,
  PRINT_BATCH_SIZE,
  PRINT_LOAD_WAIT_MS,
  PRINT_STEP_WAIT_MS,
  printHtmlDocument,
  withAutoPrintScript,
} from './run-print'
import {
  buildLabelsPrintHtml,
  buildManifestPrintHtml,
  buildPickingPrintHtml,
  type PrintManifestPayload,
  type PrintPickingPayload,
} from '@afterlead/shared'
import { buildLotLabelHtml } from './build-lot-label-html'

/**
 * Each iframe holds its own document: the initial about:blank one (readyState
 * 'complete', empty body) until srcdoc loads. `print` records (html, iframes created so far).
 */
function mockIframePrint(opts: { srcdocLoads?: boolean; rafFires?: boolean; printThrows?: boolean } = {}) {
  const { srcdocLoads = true, rafFires = true, printThrows = false } = opts
  const print = vi.fn()
  const focus = vi.fn()
  const frames: HTMLIFrameElement[] = []
  const origCreate = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, options?: ElementCreationOptions) => {
    const el = origCreate(tag, options)
    if (tag.toLowerCase() !== 'iframe') return el
    frames.push(el as HTMLIFrameElement)
    let html = ''
    const afterPrint = new Set<() => void>()
    const win = {
      print: () => {
        if (printThrows) throw new Error('blocked')
        print(html, frames.length)
        afterPrint.forEach((fn) => fn())
      },
      focus,
      addEventListener: (type: string, fn: () => void) => {
        if (type === 'afterprint') afterPrint.add(fn)
      },
      removeEventListener: (type: string, fn: () => void) => {
        if (type === 'afterprint') afterPrint.delete(fn)
      },
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        if (rafFires) cb(0)
        return 0
      },
    }
    Object.defineProperty(el, 'contentWindow', { configurable: true, get: () => win })
    Object.defineProperty(el, 'contentDocument', {
      configurable: true,
      get: () => ({
        URL: html ? 'about:srcdoc' : 'about:blank',
        readyState: 'complete',
        body: { innerHTML: html },
        fonts: { ready: Promise.resolve() },
        images: [],
      }),
    })
    Object.defineProperty(el, 'srcdoc', {
      configurable: true,
      set(v: string) {
        if (!srcdocLoads) return
        html = v
        queueMicrotask(() => el.dispatchEvent(new Event('load')))
      },
      get: () => html,
    })
    return el
  }) as typeof document.createElement)
  return { print, focus, frames }
}

function mockPreviewTab() {
  const open = vi.spyOn(window, 'open').mockReturnValue({} as Window)
  const createObjectURL = vi.fn(() => 'blob:preview')
  const revokeObjectURL = vi.fn()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
  return { open }
}

const LABEL_DOC = '<!DOCTYPE html><html><body><article class="label">x</article></body></html>'

describe('countPrintPages', () => {
  it('compte les .label et refuse une page vide', () => {
    const data = buildSampleLabelPayload({
      senderName: 'S',
      senderPhone: '98',
      senderAddress: 'A',
      senderMf: '',
    })
    const one = buildLabelsPrintHtml(data)
    expect(countPrintPages(one, '.label')).toBe(1)
    expect(countPrintPages(LABEL_DOC, '.label')).toBe(1)

    const many = buildLabelsPrintHtml({
      ...data,
      labels: Array.from({ length: 10 }, (_, i) => ({
        ...data.labels[0]!,
        orderId: `o${i}`,
        trackingNumber: `T${i}`,
      })),
    })
    expect(countPrintPages(many, '.label')).toBe(10)
    expect(countPrintPages('<!DOCTYPE html><html><body></body></html>', '.label')).toBe(0)
  })
})

describe('printHtmlDocument (iframe)', () => {
  afterEach(() => {
    cleanupPrintIframe()
    vi.restoreAllMocks()
  })

  it('appelle contentWindow.print() après load/fonts/rAF — jamais erp-print-root', async () => {
    const { print, focus } = mockIframePrint()
    const t0 = Date.now()
    const result = await printHtmlDocument(
      '<!DOCTYPE html><html><body><article class="label">x</article></body></html>',
      { expectedPages: 1, silent: true },
    )
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(print).toHaveBeenCalledTimes(1)
    expect(focus).toHaveBeenCalled()
    expect(result.printed).toBe(true)
    expect(document.getElementById('erp-print-root')).toBeNull()
  })

  it('refuse d’imprimer si expectedPages = 0', async () => {
    const { print } = mockIframePrint()
    const result = await printHtmlDocument('<!DOCTYPE html><html><body></body></html>', {
      expectedPages: 0,
      silent: true,
    })
    expect(result.printed).toBe(false)
    expect(result.error).toBeTruthy()
    expect(print).not.toHaveBeenCalled()
  })

  it('ignores the initial about:blank document: no srcdoc load → preview tab + toast, never print()', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const { print } = mockIframePrint({ srcdocLoads: false })
    const { open } = mockPreviewTab()
    const info = vi.spyOn(toast, 'info')
    const job = printHtmlDocument(LABEL_DOC, { expectedPages: 1, silent: true })
    await vi.advanceTimersByTimeAsync(PRINT_LOAD_WAIT_MS + 100)
    const result = await job
    vi.useRealTimers()
    expect(print).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledTimes(1)
    expect(info).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ printed: false, openedPreview: true })
    expect(document.querySelectorAll('iframe[data-erp-print]')).toHaveLength(0)
  })

  it('a hidden iframe that never paints (no rAF) still prints within the step cap', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const { print } = mockIframePrint({ rafFires: false })
    const job = printHtmlDocument(LABEL_DOC, { expectedPages: 1, silent: true })
    await vi.advanceTimersByTimeAsync(PRINT_STEP_WAIT_MS + 100)
    const result = await job
    vi.useRealTimers()
    expect(print).toHaveBeenCalledTimes(1)
    expect(result.printed).toBe(true)
  })

  it('print() throwing → preview tab, the job still resolves', async () => {
    const { frames } = mockIframePrint({ printThrows: true })
    const { open } = mockPreviewTab()
    const result = await printHtmlDocument(LABEL_DOC, { expectedPages: 1, silent: true })
    expect(frames).toHaveLength(1)
    expect(open).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ printed: false, openedPreview: true })
  })

  it('a new iframe per job, jobs one after another even when started together', async () => {
    const { print, frames } = mockIframePrint()
    const docA = '<!DOCTYPE html><html><body><div class="doc">A</div></body></html>'
    const docB = '<!DOCTYPE html><html><body><article class="label">B</article></body></html>'
    const [a, b] = await Promise.all([
      printHtmlDocument(docA, { silent: true }),
      printHtmlDocument(docB, { expectedPages: 1, silent: true }),
    ])
    expect(a.printed && b.printed).toBe(true)
    expect(frames).toHaveLength(2)
    expect(frames[0]).not.toBe(frames[1])
    // Second iframe created only after the first job reached print().
    expect(print.mock.calls).toEqual([
      [docA, 1],
      [docB, 2],
    ])
    expect(document.querySelectorAll('iframe[data-erp-print]')).toHaveLength(0)
  })
})

describe('prepare + reprint reach print()', () => {
  const pickingPayload: PrintPickingPayload = {
    type: 'picking',
    warehouseName: 'Entrepôt principal',
    storeName: 'Boutique',
    generatedAt: '2026-11-14T10:00:00.000Z',
    aggregated: [{ title: 'Mug', sku: 'MUG', qty: 2 }],
    orders: [
      { ref: '#1001', customer: 'Ali', lines: [{ title: 'Mug', qty: 1 }], qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' },
      { ref: '#1002', customer: 'Sana', lines: [{ title: 'Mug', qty: 1 }], qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' },
    ],
  }

  function mockApi() {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/shipping/print-jobs/picking')) return json(pickingPayload)
      if (url.endsWith('/shipping/print-jobs/labels-pdf')) {
        // Labels come back as ONE server-built PDF (the server also records the print).
        const { orderIds } = JSON.parse(String(init?.body)) as { orderIds: string[] }
        return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
          status: 200,
          headers: { 'content-type': 'application/pdf', 'X-Label-Count': String(orderIds.length) },
        })
      }
      return json({ updated: 0 })
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  afterEach(() => {
    cleanupPrintIframe()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mockTab() {
    const tab = { closed: false, close: vi.fn(), document: { title: '', body: { style: {}, textContent: '' } }, location: { replace: vi.fn() } }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:labels' }))
    return tab
  }

  it('prepare 2 orders with both boxes ticked: the picking list prints, the labels open as one PDF in a new tab', async () => {
    const fetchMock = mockApi()
    const { print } = mockIframePrint()
    const tab = mockTab()
    const outcome = await printAfterPrepare('tok', ['o1', 'o2'], { picking: true, labels: true, printMode: 'BROWSER' })
    expect(outcome.pickingError).toBeUndefined()
    expect(outcome.labelsError).toBeUndefined()
    expect(outcome.labels).toMatchObject({ kind: 'pdf', printed: true, count: 2 })
    // The only hidden-iframe print left is the picking list: labels never go through window.print().
    expect(print).toHaveBeenCalledTimes(1)
    expect(countPrintPages(String(print.mock.calls[0]![0]), '.doc')).toBe(1)
    expect(tab.location.replace).toHaveBeenCalledWith('blob:labels')
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/shipping/print-jobs/labels-pdf'))).toBe(true)
  })

  it('a failing picking job does not stop the labels', async () => {
    const fetchMock = mockApi()
    fetchMock.mockImplementationOnce(async () => new Response('boom', { status: 500 }))
    mockIframePrint()
    const tab = mockTab()
    const outcome = await printAfterPrepare('tok', ['o1', 'o2'], { picking: true, labels: true, printMode: 'BROWSER' })
    expect(outcome.pickingError).toBeTruthy()
    expect(outcome.labels).toMatchObject({ kind: 'pdf', count: 2 })
    expect(tab.location.replace).toHaveBeenCalled()
  })

  it('Réimprimer le manifest: one PDF in a new tab, the print is recorded by the server (no client mark-printed)', async () => {
    const fetchMock = mockApi()
    const { print } = mockIframePrint()
    const tab = mockTab()
    const res = await printLabelsFromClick('tok', ['o1'], { printMode: 'BROWSER' })
    expect(res).toMatchObject({ kind: 'pdf', printed: true, count: 1 })
    expect(print).not.toHaveBeenCalled()
    expect(tab.location.replace).toHaveBeenCalledWith('blob:labels')
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/shipping/labels/mark-printed'))).toBe(false)
  })

  it('the pop-up blocker refused the tab: the PDF is downloaded instead, nothing is lost', async () => {
    mockApi()
    vi.spyOn(window, 'open').mockReturnValue(null)
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:labels', revokeObjectURL: () => undefined }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const res = await printLabelsFromClick('tok', ['o1'])
    // One message only: « downloaded », never « opened » at the same time.
    expect(res).toMatchObject({ kind: 'pdf', printed: true, opened: false })
    expect(res.message).not.toMatch(/ouvert|opened/i)
    expect(click).toHaveBeenCalledTimes(1)
  })
})

describe('print matrix — structure documents', () => {
  it('1 / 10 / 100 labels : page count + pas de page vide en tête', () => {
    const base = buildSampleLabelPayload({
      senderName: 'Shop',
      senderPhone: '98111222',
      senderAddress: 'Rue 1',
      senderMf: '',
    })
    for (const n of [1, 10, 100]) {
      const data = {
        ...base,
        labels: Array.from({ length: n }, (_, i) => ({
          ...base.labels[0]!,
          orderId: `ord-${i}`,
          trackingNumber: `TRK-${i}`,
          ref: `#${i}`,
        })),
      }
      const html = buildLabelsPrintHtml(data)
      expect(countPrintPages(html, '.label')).toBe(n)
      expect(html).toMatch(/@page\s*\{\s*size:\s*100mm\s+150mm/)
      // Première page = premier label (pas de shell / page vide avant)
      const afterBody = html.slice(html.indexOf('<body>') + 6).trimStart()
      expect(afterBody.startsWith('<article class="label"')).toBe(true)
      expect(n).toBeLessThanOrEqual(PRINT_BATCH_SIZE)
    }
  })

  it('étiquette lot avec pages de suite', () => {
    const html = buildLotLabelHtml({
      type: 'lot_label',
      lotId: 'l1',
      ref: 'LOT-1',
      status: 'CLOSED',
      carrierName: 'Interne',
      warehouseName: 'WH',
      dateLabel: '29/10/2026',
      parcelsCount: 25,
      totalCod: 100,
      currency: 'TND',
      qrUrl: 'https://example.com/s/x',
      qrSvg: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"></svg>',
      pages: [
        {
          boxIndex: 1,
          boxCount: 1,
          continuation: 1,
          continuationTotal: 2,
          orders: Array.from({ length: 20 }, (_, i) => ({
            ref: `#${i}`,
            customerName: 'C',
            shippingGov: 'Tunis',
            total: 10,
          })),
        },
        {
          boxIndex: 1,
          boxCount: 1,
          continuation: 2,
          continuationTotal: 2,
          orders: Array.from({ length: 5 }, (_, i) => ({
            ref: `#${20 + i}`,
            customerName: 'C',
            shippingGov: 'Tunis',
            total: 10,
          })),
        },
      ],
    })
    expect(countPrintPages(html, '.sheet')).toBe(2)
    expect(html).toContain('suite 1/2')
    expect(html).toContain('suite 2/2')
    expect(html).toContain('svg xmlns')
    expect(html).not.toContain('api.qrserver.com')
  })

  it('liste de préparation A4', () => {
    const data: PrintPickingPayload = {
      type: 'picking',
      warehouseName: 'WH1',
      storeName: 'Boutique',
      generatedAt: '2026-10-17T10:00:00.000Z',
      aggregated: [{ title: 'Produit A', sku: 'SKU1', qty: 2 }],
      orders: [
        {
          ref: '#1',
          customer: 'Ali',
          lines: [{ title: 'Produit A', qty: 2 }],
          qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        },
      ],
    }
    const html = buildPickingPrintHtml(data)
    expect(html).toContain('@page { size: A4')
    expect(countPrintPages(html, '.doc')).toBe(1)
  })

  it('manifeste A4', () => {
    const data: PrintManifestPayload = {
      type: 'manifest',
      code: 'M-1',
      carrierName: 'Livreur',
      warehouseName: 'WH',
      pickupDate: '2026-10-29',
      manifestQrUrl: 'https://example.com/m/1',
      rows: [
        {
          ref: '#1',
          tracking: 'T1',
          client: 'Ali',
          phone: '98111222',
          governorate: 'Tunis',
          city: 'Centre',
          cod: '10.000',
        },
      ],
      totalParcels: 1,
      totalCod: '10.000',
      generatedAt: '2026-10-29T10:00:00.000Z',
    }
    const html = buildManifestPrintHtml(data)
    expect(html).toContain('@page { size: A4')
    expect(html).toContain('Manifeste')
    expect(html).toContain('M-1')
  })

  it('withAutoPrintScript injecte le script aperçu', () => {
    const html = withAutoPrintScript('<!DOCTYPE html><html><body><div class="label">x</div></body></html>')
    expect(html).toContain('window.print()')
    expect(html).toContain('document.fonts')
  })
})

/**
 * Notes manuelles (navigateurs) — à valider hors CI :
 * - Chrome / Edge / Safari / Firefox : 1, 10, 100 labels
 * - Lot avec suite ; picking ; manifeste
 * - Vérifier : pas de 1ʳᵉ page blanche ; afterprint → printedAt
 * - Safari : fallback « Ouvrir l’aperçu » si iframe bloqué
 */
