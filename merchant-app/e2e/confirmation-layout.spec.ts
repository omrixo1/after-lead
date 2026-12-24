import { expect, test, type Page, type Route } from '@playwright/test'

const user = {
  id: 'u-e2e',
  email: 'e2e@example.com',
  isSuperAdmin: false,
  tenantId: 't-e2e',
  membershipRole: 'OWNER',
  roles: [],
  fullName: 'E2E',
  tenantName: 'E2E Workspace',
}

const myAccess = {
  permissions: [
    'orders.view',
    'orders.manage',
    'confirmation.view',
    'confirmation.act',
    'products.view',
    'inventory.view',
    'settings.manage',
  ],
  isAdmin: true,
  viewAssignedOnly: false,
  stages: [],
}

const session = {
  state: 'ACTIVE',
  session: {
    id: 's-e2e',
    startedAt: '2026-12-23T10:00:00.000Z',
    pausedAt: null,
    pausedMs: 0,
    processedCount: 0,
    confirmedCount: 0,
  },
  currentOrderId: 'ord-e2e',
  callHoursOpen: true,
  callHoursNextOpenAt: null,
  agent: { id: 'u-e2e', name: 'E2E' },
  prefs: {},
  stats: {
    processedToday: 0,
    confirmedToday: 0,
    processedInSession: 0,
    confirmedInSession: 0,
    hasConnectedStore: true,
    nextCallbackAt: null,
  },
}

const order = {
  id: 'ord-e2e',
  externalNumber: '1001',
  status: 'PENDING',
  source: 'manual',
  connection: null,
  boutique: null,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-23T10:00:00.000Z',
  attemptCount: 0,
  recallCount: 0,
  maxAttempts: 5,
  callbackAt: null,
  attempts: [],
  slaBreach: false,
  customerName: 'Oii',
  phone: '99 999 999',
  phoneE164: '+21699999999',
  shippingAddress: 'Test',
  shippingGov: 'Ariana',
  shippingCity: 'Ariana Médina',
  shippingLocality: null,
  shippingLandmark: null,
  shippingZip: null,
  customerAddressRaw: 'Test, Béja',
  shippingNotes: null,
  currency: 'TND',
  isCod: true,
  lines: [
    {
      title: 'Gélules Dolera',
      variantTitle: null,
      quantity: 1,
      unitPrice: 65,
      imageUrl: null,
      lineTotal: 65,
    },
  ],
  subtotal: 65,
  shippingFee: 0,
  total: 65,
  history: {
    ready: true,
    count: 2,
    delivered: 1,
    returned: 0,
    refused: 1,
    lastCallAt: '2026-12-18T09:00:00.000Z',
    returnRate: 50,
    highRisk: true,
    items: [
      {
        id: 'prev-1',
        externalNumber: '990',
        status: 'DELIVERED',
        total: 40,
        currency: 'TND',
        createdAt: '2026-11-01T09:00:00.000Z',
        carrierStatusRaw: 'Livré',
      },
    ],
  },
}

const orderWithDup = {
  ...order,
  probableDuplicate: true,
  phoneOrdersIn48h: {
    count: 2,
    others: [{ id: 'prev-48h', externalNumber: '1003' }],
  },
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

async function mockApi(page: Page, card: typeof order = order, opts?: { delayPhoneStatsMs?: number }) {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.slice('/api'.length)
      if (path === '/auth/me') return json(route, user)
      if (path === '/team/my-access') return json(route, myAccess)
      if (path === '/team/heartbeat') return json(route, { ok: true })
      if (path === '/users/me/sidebar-modules') {
        return json(route, {
          modules: { analytics: true, finance: true, orders: true, products: true, procurement: true, pos: true },
        })
      }
      if (path === '/inventory/settings') {
        return json(route, { wmsEnabled: false, reservationMode: 'STOCK', stockSourceMode: 'AFTER_LEAD' })
      }
      if (path === '/confirmation/session' || path.startsWith('/confirmation/session')) return json(route, session)
      if (path === '/confirmation/boot' || path.startsWith('/confirmation/boot')) {
        return json(route, { session, next: { empty: false, order: card, prefetch: null }, elapsedMs: 1 })
      }
      if (path === '/confirmation/next') return json(route, { empty: false, order: card, prefetch: null })
      if (path === '/confirmation/prefetch') return json(route, { order: null })
      if (path === '/confirmation/settings') return json(route, { callOutcomeRules: [], callOutcomeDefaults: [] })
      if (path.startsWith('/orders/phone-stats')) {
        if (opts?.delayPhoneStatsMs) await new Promise((r) => setTimeout(r, opts.delayPhoneStatsMs))
        return json(route, { orders: 3, delivered: 1, returns: 0 })
      }
      if (path.includes('/carrier') || path.includes('carrier-preview')) {
        return json(route, { carrierId: null, carrierKey: null, requiresDelegation: true })
      }
      if (path === '/inventory/stock/preview') {
        return json(route, { reservationMode: 'STOCK', lines: [] })
      }
      if (path.startsWith('/confirmation/')) return json(route, { ok: true, ...session })
      if (route.request().method() === 'GET') return json(route, { items: [], total: 0 })
      return json(route, { ok: true })
    },
  )
}

async function openConfirmation(
  page: Page,
  width: number,
  height: number,
  card: typeof order = order,
  opts?: { delayPhoneStatsMs?: number },
) {
  await page.setViewportSize({ width, height })
  await page.addInitScript((u) => {
    localStorage.setItem('erp_access_token', 'e2e-access-token')
    localStorage.setItem('erp_refresh_token', 'e2e-refresh-token')
    localStorage.setItem('erp_auth_user', JSON.stringify(u))
  }, user)
  await mockApi(page, card, opts)
  await page.goto('/app/orders/confirmation')
  await page.locator('[data-testid="confirmation-edit"]').waitFor({ state: 'visible', timeout: 20_000 })
  await page.locator('[data-testid="customer-history"]').waitFor({ state: 'visible', timeout: 10_000 })
}

async function assertInsideViewport(page: Page, testId: string, height: number) {
  const box = await page.locator(`[data-testid="${testId}"]`).boundingBox()
  expect(box, testId).toBeTruthy()
  expect(box!.y + box!.height, `${testId} bottom`).toBeLessThanOrEqual(height + 0.5)
  expect(box!.y, `${testId} top`).toBeGreaterThanOrEqual(0)
}

test.describe('confirmation layout v2', () => {
  test('1440×860: Modifier and the history line stay inside the viewport', async ({ page }) => {
    await openConfirmation(page, 1440, 860)
    await assertInsideViewport(page, 'confirmation-edit', 860)
    await assertInsideViewport(page, 'customer-history', 860)
    const tile = await page.locator('[data-outcome="no_answer"]').boundingBox()
    expect(tile?.height).toBeGreaterThanOrEqual(49.5)
    expect(tile?.height).toBeLessThanOrEqual(50.5)
    await expect(page.locator('[data-outcome="no_answer"]')).toContainText(/Sans réponse|No answer|بلا رد/)
    await expect(page.locator('[data-outcome="no_answer"] .outcome-hint')).toHaveCount(0)
    await page.locator('[data-outcome="no_answer"]').hover()
    await expect(page.getByRole('tooltip')).toContainText(/Relance dans|Retry in|إعادة خلال/)
    const pageScroll = await page.evaluate(() => {
      const main = document.querySelector('main')
      return {
        doc: document.documentElement.scrollHeight - document.documentElement.clientHeight,
        main: main ? main.scrollHeight - main.clientHeight : 0,
      }
    })
    expect(pageScroll.doc).toBeLessThanOrEqual(1)
    expect(pageScroll.main).toBeLessThanOrEqual(1)
  })

  test('1512×903: Modifier and the history line stay inside the viewport', async ({ page }) => {
    await openConfirmation(page, 1512, 903)
    await assertInsideViewport(page, 'confirmation-edit', 903)
    await assertInsideViewport(page, 'customer-history', 903)
  })

  test('duplicate / 48 h chips sit in the history slot and Produits does not move after load', async ({ page }) => {
    await openConfirmation(page, 1440, 860, orderWithDup, { delayPhoneStatsMs: 400 })
    const products = page.locator('[data-testid="confirmation-products"]')
    await products.waitFor({ state: 'visible' })
    const before = await products.boundingBox()
    expect(before).toBeTruthy()
    await expect(page.locator('[data-testid="customer-dup-48h"]')).toBeVisible()
    await expect(page.locator('[data-testid="customer-dup-48h"]')).toContainText(/1003/)
    await expect(page.locator('[data-testid="customer-dup-probable"]')).toBeVisible()
    await expect(page.getByText(/commandes pour ce numéro en 48 h|orders for this number in 48 h/)).toHaveCount(0)
    await page.waitForTimeout(600)
    const after = await products.boundingBox()
    expect(after).toBeTruthy()
    expect(Math.abs((after!.y ?? 0) - (before!.y ?? 0))).toBeLessThanOrEqual(0.5)
  })

  test('outcome badge icons are opaque white', async ({ page }) => {
    await openConfirmation(page, 1440, 860)
    const style = await page.locator('.outcome-badge svg').first().evaluate((svg) => {
      const icon = getComputedStyle(svg)
      const strokeEl = svg.querySelector('path, circle, line, polyline, rect, ellipse')
      const stroke = strokeEl ? getComputedStyle(strokeEl).stroke : icon.stroke
      return { opacity: icon.opacity, stroke, color: icon.color }
    })
    expect(style.opacity).toBe('1')
    expect(style.stroke).toBe('rgb(255, 255, 255)')
  })
})
