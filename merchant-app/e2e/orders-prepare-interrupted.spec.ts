import { expect, test, type Route } from '@playwright/test'

/**
 * « Envoyer en préparation » with the async job queue: enqueue returns jobId,
 * poll shows progress, failures expose « Réessayer les échecs ».
 */

const user = {
  id: 'u-e2e',
  email: 'e2e@example.com',
  isSuperAdmin: false,
  tenantId: 't-e2e',
  membershipRole: 'OWNER',
  roles: [],
  fullName: 'E2E',
}

function order(n: number) {
  const now = new Date(Date.now() - n * 60_000).toISOString()
  return {
    id: `confirmed-${n}`,
    externalNumber: `#${1020 + n}`,
    source: 'manual',
    connection: null,
    boutique: null,
    salesChannel: null,
    customerName: `Client ${n}`,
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
    status: 'CONFIRMED',
    warehouseId: 'wh-1',
    createdAt: now,
    updatedAt: now,
    externalChangedAt: null,
  }
}

const orders = [order(1), order(2)]
const warehouse = {
  id: 'wh-1',
  name: 'Entrepôt',
  code: 'WH',
  governorate: 'Tunis',
  city: 'Tunis',
  address: 'Centre',
  phone: null,
  isDefault: true,
  active: true,
  priority: 0,
  archivedAt: null,
  externalLocationId: null,
  kind: 'INTERNAL',
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

test('prepare job poll ends with per-order failures and retry', async ({ page }) => {
  let poll = 0
  await page.addInitScript((u) => {
    localStorage.setItem('erp_access_token', 'e2e-access-token')
    localStorage.setItem('erp_refresh_token', 'e2e-refresh-token')
    localStorage.setItem('erp_auth_user', JSON.stringify(u))
    localStorage.setItem(`erp_prepare_print_v1:${u.id}`, JSON.stringify({ printLabels: false, printPicking: false }))
  }, user)
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.slice('/api'.length)
      if (path === '/auth/me') return json(route, user)
      if (path === '/orders/counts') {
        return json(route, { all: 2, returns: 0, byStatus: { CONFIRMED: 2 }, byStage: {} })
      }
      if (path === '/orders') return json(route, { items: orders, total: 2, page: 1, pageSize: 25, pageCount: 1 })
      if (path === '/shipping/prepare/prerequisites') return json(route, { ok: true, blockers: [] })
      if (path === '/shipping/settings') return json(route, { defaultCarrierAccountId: null, printMode: 'BROWSER' })
      if (path === '/shipping/accounts') return json(route, { items: [] })
      if (path === '/inventory/warehouses') return json(route, [warehouse])
      if (path === '/inventory/orders/prepare-preview') {
        return json(route, {
          orders: orders.map((o) => ({
            orderId: o.id,
            externalNumber: o.externalNumber,
            assignedWarehouseId: 'wh-1',
            assignedWarehouseName: 'Entrepôt',
            effectiveWarehouseId: 'wh-1',
            stockOk: true,
            reason: null,
            shipperRouted: false,
          })),
        })
      }
      if (path === '/shipping/prepare') {
        return json(route, {
          jobId: 'job-e2e',
          total: 2,
          status: 'PENDING',
          skipped: [],
        })
      }
      if (path === '/shipping/prepare/jobs/job-e2e') {
        poll += 1
        if (poll < 2) {
          return json(route, {
            id: 'job-e2e',
            status: 'RUNNING',
            source: 'manual',
            total: 2,
            done: 1,
            okCount: 1,
            failCount: 0,
            skipCount: 0,
            lastError: null,
            createdAt: new Date().toISOString(),
            startedAt: new Date().toISOString(),
            finishedAt: null,
            carrierAccountId: null,
            warehouseId: null,
            failures: [],
            succeededOrderIds: ['confirmed-1'],
            succeeded: [{ orderId: 'confirmed-1' }],
          })
        }
        return json(route, {
          id: 'job-e2e',
          status: 'COMPLETED',
          source: 'manual',
          total: 2,
          done: 2,
          okCount: 1,
          failCount: 1,
          skipCount: 0,
          lastError: null,
          createdAt: new Date().toISOString(),
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          carrierAccountId: null,
          warehouseId: null,
          failures: [
            {
              orderId: 'confirmed-2',
              reason: 'Transporteur indisponible',
              externalNumber: '#1022',
            },
          ],
          succeededOrderIds: ['confirmed-1'],
          succeeded: [{ orderId: 'confirmed-1' }],
        })
      }
      if (path === '/shipping/prepare/jobs/job-e2e/retry-failed') {
        return json(route, {
          id: 'job-e2e',
          status: 'PENDING',
          source: 'manual',
          total: 2,
          done: 1,
          okCount: 1,
          failCount: 0,
          skipCount: 0,
          lastError: null,
          createdAt: new Date().toISOString(),
          startedAt: new Date().toISOString(),
          finishedAt: null,
          carrierAccountId: null,
          warehouseId: null,
          failures: [],
          succeededOrderIds: ['confirmed-1'],
          succeeded: [{ orderId: 'confirmed-1' }],
        })
      }
      return json(route, { message: 'not mocked in e2e' }, 404)
    },
  )

  await page.goto('/app/orders?status=confirmed')
  const boxes = page.locator('input[data-order-status]')
  await expect(boxes).toHaveCount(2)
  await page.locator('thead input[type="checkbox"]').check()
  await page.getByRole('button', { name: /Transmettre à l’entrepôt|Release to warehouse/ }).first().click()

  const dialog = page.getByRole('dialog')
  const send = dialog.getByRole('button', { name: /Envoyer 2 commande|Send 2 order/ })
  await expect(send).toBeEnabled({ timeout: 10_000 })
  await send.click()

  await expect(dialog).toContainText('2/2', { timeout: 15_000 })
  await expect(dialog).toContainText(/1 ok/)
  await expect(dialog.getByRole('button', { name: /Réessayer les échecs \(1\)|Retry failures \(1\)/ })).toBeEnabled()
})
