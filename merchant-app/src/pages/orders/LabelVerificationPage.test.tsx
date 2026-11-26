// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import type { LabelScanResult } from '@/lib/label-verification-api'

import { LabelVerificationPage } from './LabelVerificationPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const scanApi = vi.fn<(...a: unknown[]) => Promise<LabelScanResult>>()
const missingApi = vi.fn()
vi.mock('@/lib/label-verification-api', () => ({
  fetchLabelBatches: async () => ({
    items: [
      { id: 'b2', number: 2, orderCount: 3, scannedCount: 1, createdAt: new Date().toISOString() },
      { id: 'b1', number: 1, orderCount: 1, scannedCount: 1, createdAt: new Date().toISOString() },
    ],
  }),
  fetchLabelProgress: async () => ({ scanned: 1, total: 3 }),
  fetchLabelMissing: (...a: unknown[]) => missingApi(...a),
  postLabelScan: (...a: unknown[]) => scanApi(...a),
  postLabelLeave: async () => ({ left: 1 }),
}))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('@/lib/use-query-scope', () => ({
  useQueryScope: () => ({ tenantId: 't1', userId: 'u1', appVersion: 'test' }),
}))
vi.mock('@/lib/use-store-scope', () => ({ useStoreScope: () => ({ boutiqueId: null }) }))
vi.mock('@/lib/orders-queries', () => ({ useOrdersSse: () => undefined }))
vi.mock('@/lib/config-queries', () => ({
  useInventorySettingsQuery: () => ({ data: { reservationMode: 'PARCEL_ONLY' }, isLoading: false }),
}))
vi.mock('@/lib/scan-sounds', () => ({ scanBeep: vi.fn() }))
vi.mock('@/lib/shipping-api', () => ({ printLabelsFromClick: vi.fn() }))
vi.mock('@/components/scan/QrCameraPane', () => ({ QrCameraPane: () => null }))

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

async function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <MemoryRouter>
            <LabelVerificationPage />
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    )
  })
  await flush()
  await flush()
  return host
}

async function scan(host: HTMLElement, code: string) {
  const input = host.querySelector('input') as HTMLInputElement
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, code)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await flush()
}

describe('LabelVerificationPage', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    scanApi.mockReset()
    missingApi.mockReset()
  })

  it('defaults to the last printed batch and shows the live counter', async () => {
    const host = await mount()
    expect(host.textContent).toContain('Scannés 1 / 3')
    expect(host.textContent).toContain('En attente d’un scan')
  })

  it('OK scan: big line with the bag format and counter update; sends the batch id', async () => {
    scanApi.mockResolvedValue({
      result: 'ok',
      orderId: 'o1',
      ref: '#1057',
      bags: [{ packQty: 2, qty: 1, code: 'PK-000006', name: 'Pack ×2' }],
      titles: ['Selling Plans Ski Wax'],
      progress: { scanned: 2, total: 3 },
    })
    const host = await mount()
    await scan(host, 'AL123')
    expect(scanApi).toHaveBeenCalledWith('tok', { barcode: 'AL123', batchId: 'b2', boutiqueId: null })
    expect(host.textContent).toContain('#1057 · Pack ×2 · Selling Plans Ski Wax')
    expect(host.textContent).toContain('Scannés 2 / 3')
  })

  it('unknown label is a red alert and leaves the counter alone', async () => {
    scanApi.mockResolvedValue({ result: 'unknown', barcode: 'NOPE', progress: { scanned: 1, total: 3 } })
    const host = await mount()
    await scan(host, 'NOPE')
    const alert = host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Étiquette inconnue')
    expect(host.textContent).toContain('Scannés 1 / 3')
  })

  it('« Terminer » lists the missing labels with Réimprimer / Laisser en À étiqueter', async () => {
    missingApi.mockResolvedValue({
      items: [{ orderId: 'o9', externalNumber: '#1060', trackingNumber: 'AL9', customerName: 'Sami', batchNumbers: [2] }],
    })
    const host = await mount()
    const finish = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Terminer')!
    await act(async () => {
      finish.click()
    })
    await flush()
    await flush()
    const text = document.body.textContent ?? ''
    expect(text).toContain('Résumé de la vérification')
    expect(text).toContain('#1060')
    expect(text).toContain('Réimprimer')
    expect(text).toContain('Laisser en À étiqueter')
  })
})
