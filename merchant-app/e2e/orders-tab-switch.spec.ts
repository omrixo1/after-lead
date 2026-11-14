import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * Order list tabs never show another tab's rows, even when responses arrive out of order,
 * and the selection is cleared on every switch. The API is fully mocked (no backend, no DB).
 */

const TAB_API_STATUS = {
  pending: 'PENDING',
  confirmed: 'CONFIRMED',
  packing: 'PACKING',
  ready: 'READY_TO_SHIP',
} as const
type TabId = keyof typeof TAB_API_STATUS
type ApiStatus = (typeof TAB_API_STATUS)[TabId]

const ROWS_PER_TAB = 6
/** Earlier tabs answer slower than later ones, so quick switches get responses out of order. */
const LATENCY_MS: Record<ApiStatus, number> = {
  PENDING: 1200,
  CONFIRMED: 250,
  PACKING: 700,
  READY_TO_SHIP: 60,
}

const user = {
  id: 'u-e2e',
  email: 'e2e@example.com',
  isSuperAdmin: false,
  tenantId: 't-e2e',
  membershipRole: 'OWNER',
  roles: [],
  fullName: 'E2E',
}

function order(status: ApiStatus, n: number) {
  const now = new Date(Date.now() - n * 60_000).toISOString()
  return {
    id: `${status.toLowerCase()}-${n}`,
    externalNumber: `${status.slice(0, 2)}${1000 + n}`,
    source: 'manual',
    connection: null,
    boutique: null,
    salesChannel: null,
    customerName: `Client ${status} ${n}`,
    phone: '22 100 100',
    phoneE164: '+21622100100',
    governorate: 'Tunis',
    city: 'Tunis',
    address: 'Centre',
    total: 20,
    currency: 'TND',
    shippingFee: 7,
    isCod: true,
    linesSummary: { title: 'Article', count: 1, qty: 1, items: [{ title: 'Article', qty: 1 }] },
    status,
    createdAt: now,
    updatedAt: now,
    externalChangedAt: null,
  }
}

const ordersByStatus = Object.fromEntries(
  Object.values(TAB_API_STATUS).map((s) => [s, Array.from({ length: ROWS_PER_TAB }, (_, i) => order(s, i))]),
) as Record<ApiStatus, ReturnType<typeof order>[]>

const counts = {
  all: ROWS_PER_TAB * 4,
  returns: 0,
  byStatus: Object.fromEntries(Object.values(TAB_API_STATUS).map((s) => [s, ROWS_PER_TAB])),
  byStage: {},
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

async function mockApi(page: Page) {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.slice('/api'.length)
      if (path === '/auth/me') return json(route, user)
      if (path === '/orders/counts') return json(route, counts)
      if (path === '/orders') {
        const status = url.searchParams.get('status') as ApiStatus | null
        const items = status ? ordersByStatus[status] ?? [] : Object.values(ordersByStatus).flat()
        await new Promise((r) => setTimeout(r, status ? LATENCY_MS[status] : 300))
        return json(route, { items, total: items.length, page: 1, pageSize: 25, pageCount: 1 })
      }
      // Everything else: unavailable (never proxied to a real API).
      return json(route, { message: 'not mocked in e2e' }, 404)
    },
  )
}

/** Records any moment where a visible row does not belong to the selected tab. */
async function watchRows(page: Page) {
  await page.evaluate((tabStatus) => {
    const w = window as unknown as { __rowViolations: string[] }
    w.__rowViolations = []
    const check = () => {
      const active = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"][data-tab-id]')
      const tab = active?.dataset.tabId
      if (!tab || !(tab in tabStatus)) return
      for (const box of document.querySelectorAll<HTMLInputElement>('input[data-order-status]')) {
        if (box.dataset.orderStatus !== tab) w.__rowViolations.push(`${tab} showed ${box.dataset.orderStatus}`)
      }
    }
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'data-order-status'],
    })
  }, TAB_API_STATUS)
}

const rows = (page: Page) => page.locator('input[data-order-status]')
const checkedRows = (page: Page) => page.locator('input[data-order-status]:checked')
const tab = (page: Page, id: TabId) => page.locator(`[role="tab"][data-tab-id="${id}"]`)

async function expectTabRows(page: Page, id: TabId) {
  await expect(tab(page, id)).toHaveAttribute('aria-selected', 'true')
  await expect(rows(page)).toHaveCount(ROWS_PER_TAB, { timeout: 5_000 })
  const statuses = await rows(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.orderStatus))
  expect(new Set(statuses)).toEqual(new Set([id]))
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((u) => {
    localStorage.setItem('erp_access_token', 'e2e-access-token')
    localStorage.setItem('erp_refresh_token', 'e2e-refresh-token')
    localStorage.setItem('erp_auth_user', JSON.stringify(u))
  }, user)
  await mockApi(page)
})

test('switching tabs quickly never shows another tab’s rows and clears the selection', async ({ page }) => {
  await page.goto('/app/orders?status=pending')
  await expectTabRows(page, 'pending')
  await watchRows(page)

  await rows(page).first().check()
  await expect(checkedRows(page)).toHaveCount(1)

  const switches: TabId[] = ['confirmed', 'packing', 'pending', 'ready', 'confirmed']
  for (const id of switches) {
    await tab(page, id).click()
    await expect(tab(page, id)).toHaveAttribute('aria-selected', 'true')
    await expect(checkedRows(page)).toHaveCount(0)
    await expect(page.locator('thead input[type="checkbox"]:checked')).toHaveCount(0)
    // Keep going before this tab's (possibly slower) response lands.
    await page.waitForTimeout(80)
  }

  await expectTabRows(page, 'confirmed')
  // Late responses from tabs left earlier (pending is the slowest) must not replace the rows.
  await page.waitForTimeout(LATENCY_MS.PENDING + 300)
  await expectTabRows(page, 'confirmed')

  const violations = await page.evaluate(() => (window as unknown as { __rowViolations: string[] }).__rowViolations)
  expect(violations).toEqual([])
})

test('scrolling the tab strip stays where the user left it', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 })
  await page.goto('/app/orders?status=pending')
  await expectTabRows(page, 'pending')
  const strip = page.locator('[role="tablist"]').first()
  const scrollPos = () => strip.evaluate((el) => Math.abs(el.scrollLeft))
  const maxScroll = await strip.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(maxScroll).toBeGreaterThan(50)

  await strip.evaluate((el) => {
    el.scrollTo({ left: (el.scrollWidth - el.clientWidth) * (document.dir === 'rtl' ? -1 : 1), behavior: 'instant' })
  })
  await page.waitForTimeout(600)
  expect(await scrollPos()).toBeGreaterThan(maxScroll - 5)

  // Opening a tab still brings it into view.
  await tab(page, 'pending').evaluate((el) => el.scrollIntoView({ inline: 'center' }))
  await strip.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }))
  await tab(page, 'ready').click()
  await expect(tab(page, 'ready')).toHaveAttribute('aria-selected', 'true')
  await expect(tab(page, 'ready')).toBeInViewport()
})

test('each switch after a selection starts empty, then shows only the new tab', async ({ page }) => {
  await page.goto('/app/orders?status=pending')
  await expectTabRows(page, 'pending')
  await watchRows(page)

  for (const id of ['confirmed', 'packing', 'ready', 'pending', 'confirmed'] as TabId[]) {
    await rows(page).nth(1).check()
    await tab(page, id).click()
    await expect(checkedRows(page)).toHaveCount(0)
    await expectTabRows(page, id)
    await expect(checkedRows(page)).toHaveCount(0)
  }

  const violations = await page.evaluate(() => (window as unknown as { __rowViolations: string[] }).__rowViolations)
  expect(violations).toEqual([])
})
