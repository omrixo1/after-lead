import { expect, test, type Page, type Route } from '@playwright/test'

import { browserScanClips, type ClipHit } from './card-clip-scan'

/**
 * Card soft shadows must not sit flush against a scrollport edge.
 * Visits main routes at desktop / tablet / phone and fails on any hit.
 */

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
    'returns.view',
    'returns.manage',
    'products.view',
    'inventory.view',
    'purchasing.view',
    'finance.view',
    'analytics.view',
    'settings.manage',
    'wms.view',
    'wms.receive',
    'wms.pick',
    'wms.pack',
    'wms.team.view',
    'wms.all_warehouses',
    'delivery.view',
    'delivery.manage',
  ],
  isAdmin: true,
  viewAssignedOnly: false,
  stages: [],
}

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'phone', width: 390, height: 844 },
] as const

const ROUTES: { path: string; label: string }[] = [
  { path: '/app', label: 'Accueil' },
  { path: '/app/orders', label: 'Commandes' },
  { path: '/app/orders/confirmation', label: 'Appels à confirmer' },
  { path: '/app/orders/expedition', label: 'Expédition' },
  { path: '/app/orders/returns', label: 'Retours' },
  { path: '/app/wms/preparation', label: 'Préparation' },
  { path: '/app/wms/reception', label: 'Réception' },
  { path: '/app/products', label: 'Catalogue' },
  { path: '/app/products/inventory', label: 'Stock' },
  { path: '/app/products/achats', label: 'Achats' },
  { path: '/app/finance', label: 'Finance' },
  { path: '/app/analytics', label: 'Analytique › Vue d’ensemble' },
  { path: '/app/analytics?tab=products', label: 'Analytique › Produits' },
  { path: '/app/analytics?tab=confirmations', label: 'Analytique › Confirmations' },
  { path: '/app/analytics?tab=orders', label: 'Analytique › Commandes' },
  { path: '/app/analytics?tab=delivery', label: 'Analytique › Livraison' },
  { path: '/app/analytics?tab=returns', label: 'Analytique › Retours' },
  { path: '/app/analytics?tab=entrepot', label: 'Analytique › Entrepôt' },
  { path: '/app/analytics?tab=preparation', label: 'Analytique › Préparation' },
  { path: '/app/settings/compte', label: 'Réglages › Compte' },
  { path: '/app/settings/entreprise', label: 'Réglages › Entreprise' },
  { path: '/app/settings/confirmation', label: 'Réglages › Confirmation' },
  { path: '/app/settings/inventaire', label: 'Réglages › Inventaire' },
  { path: '/app/settings/livraison', label: 'Réglages › Livraison' },
]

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
      if (path === '/team/my-access') return json(route, myAccess)
      if (path === '/team/heartbeat') return json(route, { ok: true })
      if (path === '/users/me/sidebar-modules') {
        return json(route, {
          modules: {
            analytics: true,
            finance: true,
            orders: true,
            products: true,
            procurement: true,
            pos: true,
          },
        })
      }
      if (path === '/inventory/settings') {
        return json(route, {
          wmsEnabled: true,
          reservationMode: 'LOCATION',
          stockSource: 'AFTERLEAD',
        })
      }
      if (path === '/shipping/settings') return json(route, { lotsEnabled: true })
      if (path.startsWith('/analytics')) {
        return json(route, {
          restricted: false,
          kpis: {
            orders: { value: 12, previous: 10 },
            revenue: { value: 1200, previous: 1000 },
          },
          series: [{ date: '2026-05-01', orders: 3, revenue: 300 }],
          topProducts: [{ title: 'Produit A', sku: 'A', qty: 4, revenue: 200 }],
          agents: [{ userId: 'u1', name: 'Agent', calls: 10, confirmed: 7 }],
          tables: {},
          metrics: [],
          filters: { members: [], shops: [], channels: [], products: [] },
        })
      }
      if (path === '/orders/counts' || path.endsWith('/counts')) {
        return json(route, { all: 0, returns: 0, byStatus: {}, byStage: {} })
      }
      if (path === '/orders') {
        return json(route, { items: [], total: 0, page: 1, pageSize: 25, pageCount: 0 })
      }
      if (path === '/inventory/warehouses' || path.endsWith('/warehouses')) {
        return json(route, { items: [{ id: 'wh1', name: 'Main', isDefault: true }] })
      }
      if (route.request().method() === 'GET') return json(route, { items: [], total: 0 })
      return json(route, { ok: true })
    },
  )
}

async function scanClips(page: Page): Promise<ClipHit[]> {
  await page.waitForTimeout(400)
  return page.evaluate(browserScanClips)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((u) => {
    localStorage.setItem('erp_access_token', 'e2e-access-token')
    localStorage.setItem('erp_refresh_token', 'e2e-refresh-token')
    localStorage.setItem('erp_auth_user', JSON.stringify(u))
  }, user)
  await mockApi(page)
})

for (const vp of VIEWPORTS) {
  test(`no clipped card shadows @ ${vp.name} (${vp.width}×${vp.height})`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: vp.width, height: vp.height })
    const failures: string[] = []

    for (const route of ROUTES) {
      await page.goto(route.path, { waitUntil: 'domcontentloaded' })
      // Phone shell still has <main>; wait for app chrome or skip login bounce.
      const main = page.locator('main').first()
      const login = page.getByRole('heading', { name: /connexion|sign in|after lead/i }).first()
      try {
        await Promise.race([
          main.waitFor({ state: 'visible', timeout: 12_000 }),
          login.waitFor({ state: 'visible', timeout: 12_000 }),
        ])
      } catch {
        failures.push(`${route.label} (${route.path}): shell did not mount`)
        continue
      }
      if (await login.isVisible().catch(() => false)) {
        failures.push(`${route.label} (${route.path}): redirected to login`)
        continue
      }
      const hits = await scanClips(page)
      if (hits.length) {
        failures.push(
          `${route.label} (${route.path}): ${hits.length} hit(s)\n` +
            hits
              .slice(0, 8)
              .map(
                (h) =>
                  `  · <${h.tag}> r=${h.radius} gap=${JSON.stringify(h.gap)} clip=<${h.clipTag} ${h.clipOverflow}> ${h.className}`,
              )
              .join('\n'),
        )
      }
    }

    expect(failures, failures.join('\n\n')).toEqual([])
  })
}

test('before/after probe on Analytique › Produits @ 1440×900', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app/analytics?tab=products', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('main').first()).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(600)

  // Fixture scrollport + card (route may error on mocked analytics payload).
  await page.evaluate(() => {
    const existing = document.getElementById('card-clip-fixture')
    existing?.remove()
    const host = document.createElement('div')
    host.id = 'card-clip-fixture'
    host.setAttribute('data-page-scroll', '')
    host.className = 'overflow-auto'
    host.style.cssText =
      'position:fixed;inset:80px 40px 40px 260px;z-index:9999;padding:8px 24px 32px;background:var(--surface-1,#f6f6f7);'
    const probe = document.createElement('div')
    probe.id = 'card-clip-probe'
    probe.className = 'rounded-[20px] bg-surface-2 shadow-card'
    probe.style.cssText = 'height:72px;width:100%;margin:0;'
    host.appendChild(probe)
    document.body.appendChild(host)
  })

  const after = await scanClips(page)

  await page.evaluate(() => {
    document.documentElement.style.setProperty(
      '--elevation-card',
      '0 0 0 1px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.06), 0 4px 16px rgba(0,0,0,0.03)',
    )
    const fixture = document.getElementById('card-clip-fixture')
    if (fixture) fixture.style.padding = '0'
    const probe = document.getElementById('card-clip-probe')
    if (probe) {
      probe.style.boxShadow =
        '0 0 0 1px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.06), 0 4px 16px rgba(0,0,0,0.03)'
    }
  })

  const before = await scanClips(page)

  console.log('[card-clip BEFORE]', JSON.stringify(before.slice(0, 12), null, 2))
  console.log('[card-clip AFTER]', JSON.stringify(after.slice(0, 12), null, 2))
  console.log(`[card-clip] before=${before.length} after=${after.length}`)

  expect(after, `AFTER still has clips:\n${JSON.stringify(after.slice(0, 5), null, 2)}`).toEqual([])
  expect(before.length, 'BEFORE probe should find clips when padding/ring reverted').toBeGreaterThan(0)
})
