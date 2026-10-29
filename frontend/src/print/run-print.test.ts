/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildSampleLabelPayload } from './sample-label'
import {
  cleanupPrintIframe,
  countPrintPages,
  PRINT_BATCH_SIZE,
  printHtmlDocument,
  printLabelsPayload,
  withAutoPrintScript,
} from './run-print'
import { buildLabelsPrintHtml } from './build-print-html'
import { buildLotLabelHtml } from './build-lot-label-html'
import { buildPickingPrintHtml, buildManifestPrintHtml } from './build-print-html'
import type { PrintManifestPayload, PrintPickingPayload } from './types'

function mockIframePrint() {
  const print = vi.fn()
  const focus = vi.fn()
  const addEventListener = vi.fn()
  const removeEventListener = vi.fn()
  const origCreate = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    const el = origCreate(tag)
    if (tag.toLowerCase() === 'iframe') {
      Object.defineProperty(el, 'contentWindow', {
        configurable: true,
        get: () => ({
          print,
          focus,
          addEventListener,
          removeEventListener,
          requestAnimationFrame: (cb: FrameRequestCallback) => {
            cb(0)
            return 0
          },
        }),
      })
      Object.defineProperty(el, 'contentDocument', {
        configurable: true,
        get: () => ({
          readyState: 'complete',
          fonts: { ready: Promise.resolve() },
          images: [],
        }),
      })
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
  return { print, focus }
}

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

  it('printLabelsPayload génère le HTML puis print()', async () => {
    const { print } = mockIframePrint()
    const data = buildSampleLabelPayload({
      senderName: 'S',
      senderPhone: '98',
      senderAddress: 'A',
      senderMf: '',
    })
    const started = Date.now()
    const result = await printLabelsPayload(data, { silent: true })
    expect(Date.now() - started).toBeLessThan(2000)
    expect(print).toHaveBeenCalled()
    expect(result.printed).toBe(true)
    expect(result.count).toBe(1)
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
