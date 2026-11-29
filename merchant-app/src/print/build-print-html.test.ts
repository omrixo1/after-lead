import { describe, expect, it } from 'vitest'

import { buildLabelsPrintHtml, buildPickingPrintHtml, escapeHtml, type PrintPickingPayload } from '@afterlead/shared'
import { buildSampleLabelPayload } from './sample-label'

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
    expect(html).toContain('AL79TN1042')
  })

  it('no text below 7pt anywhere on the label', () => {
    const html = buildLabelsPrintHtml(
      buildSampleLabelPayload({ senderName: 'S', senderPhone: '98', senderAddress: 'A', senderMf: '' }),
    )
    const sizes = [...html.matchAll(/font-size:\s*([\d.]+)(pt|px|mm)/g)]
    expect(sizes.length).toBeGreaterThan(5)
    for (const [, value, unit] of sizes) {
      const pt = unit === 'pt' ? Number(value) : unit === 'px' ? Number(value) * 0.75 : Number(value) * 2.835
      expect(pt).toBeGreaterThanOrEqual(7)
    }
  })

  it('the client block is the biggest text: name 12pt, phone 16pt bold, address and zone 10pt bold', () => {
    const html = buildLabelsPrintHtml(
      buildSampleLabelPayload({ senderName: 'S', senderPhone: '98', senderAddress: 'A', senderMf: '' }),
    )
    const rule = (selector: string) => new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`).exec(html)?.[1] ?? ''
    const bold = /font-weight:\s*(700|800|900)/
    expect(rule('.client-name')).toMatch(/font-size:\s*12pt/)
    expect(rule('.client-phone')).toMatch(/font-size:\s*16pt/)
    expect(rule('.client-phone')).toMatch(bold)
    for (const sel of ['.client-addr', '.client-zone']) {
      expect(rule(sel)).toMatch(/font-size:\s*10pt/)
      expect(rule(sel)).toMatch(bold)
    }
    expect(rule('.pay-bar')).toMatch(/font-size:\s*14pt/)
  })

  it('the label carries the repère after the street, and localité + code postal in the zone line', () => {
    const data = buildSampleLabelPayload({ senderName: 'S', senderPhone: '98', senderAddress: 'A', senderMf: '' })
    const label = {
      ...data.labels[0]!,
      shippingAddress: '12 rue de Marseille',
      shippingCity: 'La Marsa',
      shippingGov: 'Tunis',
      shippingLandmark: 'face à la poste',
      shippingLocality: 'Marsa Plage',
      shippingZip: '2070',
    }
    const html = buildLabelsPrintHtml({ ...data, labels: [label] })
    expect(html).toContain('12 rue de Marseille · face à la poste')
    expect(html).toMatch(/Marsa Plage · La Marsa · [^<]*Tunis[^<]* · 2070/)
  })

  it('A4 prints four labels per sheet, A6 prints the label at 105×148 mm', () => {
    const base = buildSampleLabelPayload({ senderName: 'S', senderPhone: '98', senderAddress: 'A', senderMf: '' })
    const labels = Array.from({ length: 5 }, (_, i) => ({ ...base.labels[0]!, orderId: `o${i}`, ref: `#${i}` }))
    const sheets = buildLabelsPrintHtml({ ...base, labels, labelFormat: 'A4_4' })
    expect(sheets).toMatch(/@page\s*\{\s*size:\s*A4/)
    expect(sheets.match(/class="sheet"/g)).toHaveLength(2)
    expect(buildLabelsPrintHtml({ ...base, labelFormat: 'A4_1' })).toMatch(/@page\s*\{\s*size:\s*105mm\s+148mm/)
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
