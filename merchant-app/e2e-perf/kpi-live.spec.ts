import { expect, test, type Page } from '@playwright/test'

import { signInPerfOwner } from './perf-session'

/** « Orders » and « Pending (live) » follow order changes made elsewhere, without a reload. */

const kpi = async (page: Page, key: 'all' | 'pending') =>
  Number(await page.locator(`[data-kpi="${key}"]`).getAttribute('data-kpi-value'))
const kpis = async (page: Page) => ({ orders: await kpi(page, 'all'), pending: await kpi(page, 'pending') })

const ready = (page: Page) => expect(page.locator('[data-kpi="all"][data-kpi-value]')).toBeVisible()

test('KPI strip updates within 2 s and never keeps an older figure after reload', async ({ page, context }) => {
  await signInPerfOwner(page, context)
  // The app renews its session while booting: write with the token it is using now.
  const headers = { Authorization: '' }
  page.on('request', (req) => {
    const auth = req.headers().authorization
    if (auth) headers.Authorization = auth
  })
  await page.goto('/app/orders')
  await ready(page)
  await page.waitForTimeout(2000) // the live stream is open
  // Another client (the API) changes orders: the page only learns it from the live stream.
  const create = async () => {
    const res = await page.request.post('/api/orders', {
      headers,
      data: {
        customerName: 'Live KPI',
        customerPhone: '22123456',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: 'Rue de test',
        computeTotal: true,
        lines: [{ title: 'Article', quantity: 1, unitPrice: 30 }],
      },
    })
    expect(res.ok(), await res.text()).toBe(true)
    return (await res.json()) as { id: string; status: string }
  }

  const before = await kpis(page)
  const order = await create()
  expect(order.status).toBe('PENDING')
  await expect.poll(() => kpis(page), { timeout: 2000 }).toEqual({
    orders: before.orders + 1,
    pending: before.pending + 1,
  })

  const cancel = await page.request.patch(`/api/orders/${order.id}/status`, {
    headers,
    data: { status: 'CANCELLED', reason: 'e2e' },
  })
  expect(cancel.ok(), await cancel.text()).toBe(true)
  await expect.poll(() => kpis(page), { timeout: 2000 }).toEqual({
    orders: before.orders + 1,
    pending: before.pending,
  })

  // The persisted cache now holds these figures; an order arrives while the app is closed.
  await page.waitForTimeout(2000)
  await page.goto('about:blank')
  await create()
  await page.goto('/app/orders')
  await ready(page)
  await expect.poll(() => kpis(page), { timeout: 3000 }).toEqual({
    orders: before.orders + 2,
    pending: before.pending + 1,
  })
})
