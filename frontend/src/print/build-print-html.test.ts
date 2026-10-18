import { describe, expect, it } from 'vitest'

import { buildLabelsPrintHtml, buildPickingPrintHtml, escapeHtml } from './build-print-html'
import { buildSampleLabelPayload } from './sample-label'
import type { PrintPickingPayload } from './types'

describe('escapeHtml', () => {
  it('échappe les caractères dangereux', () => {
    expect(escapeHtml(`a<b>&"c'`)).toBe('a&lt;b&gt;&amp;&quot;c&#39;')
  })
})

describe('buildLabelsPrintHtml', () => {
  it('produit un document HTML autonome 100×150 avec SVG inline', () => {
    const data = buildSampleLabelPayload({
      senderName: 'Shop <Test>',
      senderPhone: '98111222',
      senderAddress: 'Rue 1',
      senderMf: 'MF/1',
    })
    const html = buildLabelsPrintHtml(data)
    expect(html).toMatch(/^<!DOCTYPE html>/)
    expect(html).toContain('@page { size: 100mm 150mm; margin: 0; }')
    expect(html).toContain('class="label"')
    expect(html).toContain(data.labels[0]!.qrSvg.slice(0, 40))
    expect(html).toContain(data.labels[0]!.barcodeSvg.slice(0, 40))
    expect(html).toContain('Shop &lt;Test&gt;')
    expect(html).not.toContain('fonts.googleapis.com')
    expect(html).not.toContain('erp-print-root')
    expect(html).toContain('Bon de livraison')
  })

  it('injecte un logo data URL si fourni', () => {
    const data = buildSampleLabelPayload({
      senderName: 'S',
      senderPhone: '98',
      senderAddress: 'A',
      senderMf: '',
    })
    const logo = 'data:image/png;base64,abc'
    const html = buildLabelsPrintHtml(data, { logoDataUrl: logo })
    expect(html).toContain(`src="${logo}"`)
  })
})

describe('buildPickingPrintHtml', () => {
  it('produit une liste de préparation A4', () => {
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
    expect(html).toContain('Liste de préparation')
    expect(html).toContain('Produit A')
    expect(html).toContain('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    expect(html).not.toContain('erp-print-root')
  })
})
