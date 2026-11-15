import { expect, test, type Route } from '@playwright/test'

/**
 * « Envoyer en préparation » when a prepare request dies (slow DB, timeout): the dialog
 * finishes with the error, the real status re-read from the server and « Réessayer les
 * échecs ». The API is fully mocked (no backend, no DB).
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

test('an interrupted prepare request ends with the real status and a retry', async ({ page }) => {
  const prepareCalls: string[][] = []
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
        const ids = (route.request().postDataJSON() as { orderIds: string[] }).orderIds
        prepareCalls.push(ids)
        // First order goes through; the request for the second one dies.
        if (prepareCalls.length === 1) {
          return json(route, {
            ok: ids.map((orderId) => ({ orderId, externalNumber: null })),
            failed: [],
            total: ids.length,
            done: ids.length,
            targetStatus: 'PACKING',
            skipped: [],
          })
        }
        return route.abort('failed')
      }
      if (path === '/shipping/prepare/status') {
        return json(route, {
          orders: [{ orderId: 'confirmed-2', externalNumber: '#1022', status: 'CONFIRMED', lastError: null }],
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

  // One order per request until the server pace is known.
  await expect(dialog.getByRole('alert')).toContainText(/Envoi interrompu|Sending interrupted/, { timeout: 10_000 })
  expect(prepareCalls).toEqual([['confirmed-1'], ['confirmed-2']])
  await expect(dialog).toContainText('2/2')
  await expect(dialog).toContainText(/1 ok/)
  await expect(dialog).toContainText(/Confirmée|Confirmed/)
  await expect(dialog.getByRole('button', { name: /Réessayer les échecs \(1\)|Retry failures \(1\)/ })).toBeEnabled()
})
