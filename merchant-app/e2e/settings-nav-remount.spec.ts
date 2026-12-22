import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * Réglages left menu must stay the same DOM node across in-section navigations.
 * After the first visit, content swaps without a route skeleton; CLS ≈ 0.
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
    'settings.manage',
    'orders.settings',
    'confirmation.settings',
    'inventory.view',
    'products.settings',
    'delivery.view',
    'delivery.manage',
    'users.manage',
    'activity.view',
  ],
  isAdmin: true,
  viewAssignedOnly: false,
  stages: [],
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
      if (path === '/team/my-access') return json(route, myAccess)
      if (path === '/team/heartbeat') return json(route, { ok: true })
      if (path === '/users/me/sidebar-modules') {
        return json(route, {
          modules: { analytics: true, finance: true, orders: true, products: true, procurement: true, pos: true },
        })
      }
      if (path === '/users/me/account' || path === '/users/me/account/profile') {
        return json(route, {
          id: 'u-e2e',
          email: 'e2e@example.com',
          pendingEmail: null,
          fullName: 'E2E',
          phone: '',
          jobTitle: '',
          avatarDataUrl: null,
          status: 'ACTIVE',
          accountCreatedAt: '2026-01-01T00:00:00.000Z',
          locale: 'fr',
          membershipRole: 'OWNER',
          teams: [],
          memberSince: '2026-01-01T00:00:00.000Z',
          tenantName: 'E2E Workspace',
        })
      }
      if (path === '/users/me/preferences' || path === '/users/me/workspace-appearance') {
        return json(route, { appearance: {}, locale: 'fr' })
      }
      if (path === '/users/me/notification-preferences') {
        return json(route, { notifications: {} })
      }
      if (path === '/users/me/sessions') return json(route, [])
      if (path === '/users/me/security/totp') return json(route, { enabled: false })
      if (path === '/users/me/security/login-history') return json(route, [])
      if (path === '/users/me/security/workspace') {
        return json(route, { require2fa: false, sessionMaxDays: 30 })
      }
      if (path === '/users/me' || path.startsWith('/users/me')) {
        return json(route, {
          id: 'u-e2e',
          email: 'e2e@example.com',
          fullName: 'E2E',
          phone: '',
          locale: 'fr',
          jobTitle: '',
          membershipRole: 'OWNER',
          teams: [],
        })
      }
      if (path === '/team/users' || path.startsWith('/team/users') || path.includes('/settings/users')) {
        return json(route, { items: [], users: [], total: 0 })
      }
      if (path === '/inventory/settings') {
        return json(route, {
          wmsEnabled: true,
          reservationMode: 'PARCEL_ONLY',
          stockSourceMode: 'AFTER_LEAD',
          stockSource: 'AFTERLEAD',
          sellWithoutStockMode: 'NEVER',
        })
      }
      if (path === '/shipping/settings') return json(route, { lotsEnabled: true })
      if (path === '/orders/counts' || path.endsWith('/counts')) {
        return json(route, { all: 0, returns: 0, byStatus: {}, byStage: {} })
      }
      if (path.includes('/workflow') || path.includes('/stages')) return json(route, { stages: [] })
      if (path.includes('/boutiques') || path.includes('/sales-channels') || path.includes('/channels')) {
        return json(route, { items: [], boutiques: [], channels: [], connections: [] })
      }
      if (path.includes('/confirmation/settings') || path === '/confirmation/settings') {
        return json(route, { callOutcomeRules: [], callOutcomeDefaults: [] })
      }
      if (path.includes('/warehouses')) {
        return json(route, [{ id: 'wh1', name: 'Main', isDefault: true, active: true, archivedAt: null }])
      }
      if (route.request().method() === 'GET') return json(route, { items: [], total: 0 })
      return json(route, { ok: true })
    },
  )
}

async function seedAuth(page: Page) {
  await page.addInitScript((u) => {
    localStorage.setItem('erp_access_token', 'e2e-access-token')
    localStorage.setItem('erp_refresh_token', 'e2e-refresh-token')
    localStorage.setItem('erp_auth_user', JSON.stringify(u))
  }, user)
}

async function waitForSettingsNav(page: Page) {
  await page.locator('[data-testid="settings-nav"]').waitFor({ state: 'visible', timeout: 20_000 })
}

/** Click a Réglages left-nav item by its link href (SPA navigation — no full reload). */
async function clickSettingsNav(page: Page, href: string) {
  await page.locator(`[data-testid="settings-nav"] a[href="${href}"]`).click()
}

test.describe('settings nav remount', () => {
  test('left menu DOM stays; no skeleton after first visit; CLS 0', async ({ page }) => {
    // Opacity-only content enter (no translate) so intentional motion does not inflate CLS.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page)
    await seedAuth(page)

    await page.goto('/app/settings/compte', { waitUntil: 'domcontentloaded' })
    await waitForSettingsNav(page)

    // First visit may paint a content skeleton; wait until content is ready, then for idle
    // prefetch of the other Réglages chunks.
    await page.locator('[data-layout-content]').waitFor({ state: 'attached', timeout: 20_000 })
    await expect(page.locator('[data-testid="layout-content-skeleton"]')).toHaveCount(0, {
      timeout: 15_000,
    })
    // Idle prefetch of every Réglages chunk (requestIdleCallback ~200 ms fallback).
    await page.waitForTimeout(1200)

    const navHandle = await page.locator('[data-testid="settings-nav"]').elementHandle()
    expect(navHandle).not.toBeNull()

    await page.evaluate(() => {
      ;(window as unknown as { __clsAccum?: number }).__clsAccum = 0
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as PerformanceEntry[]) {
          const e = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean }
          if (e.hadRecentInput) continue
          ;(window as unknown as { __clsAccum: number }).__clsAccum += e.value ?? 0
        }
      })
      // No buffered entries — only shifts from the navigations under test.
      po.observe({ type: 'layout-shift', buffered: false })
      ;(window as unknown as { __clsPo?: PerformanceObserver }).__clsPo = po
    })

    async function assertNavSame(label: string) {
      const same = await page.evaluate((el) => {
        return document.querySelector('[data-testid="settings-nav"]') === el
      }, navHandle)
      expect(same, `settings-nav remounted after ${label}`).toBe(true)
    }

    /** Route/layout Suspense fallback only — not in-page data skeletons. */
    async function sampleRouteSkeleton(ms = 400): Promise<number> {
      let max = 0
      const steps = Math.ceil(ms / 40)
      for (let i = 0; i < steps; i++) {
        const busy = await page.locator('[data-testid="layout-content-skeleton"]').count()
        max = Math.max(max, busy)
        await page.waitForTimeout(40)
      }
      return max
    }

    async function hoverThenClickNav(href: string) {
      const link = page.locator(`[data-testid="settings-nav"] a[href="${href}"]`)
      await link.hover()
      await page.waitForTimeout(120)
      await link.click()
    }

    // Mon compte → Marques & boutiques
    await hoverThenClickNav('/app/settings/marques')
    await page.waitForURL(/\/app\/settings\/marques/, { timeout: 15_000 })
    await assertNavSame('marques')
    const busyMarques = await sampleRouteSkeleton()

    // Marques → Canaux de vente (same workspace tab — never route skeleton)
    await page.getByRole('tab', { name: 'Canaux de vente' }).click()
    await page.waitForURL(/tab=canaux/, { timeout: 15_000 })
    await assertNavSame('canaux tab')
    const busyCanaux = await sampleRouteSkeleton()

    // → Stock & entrepôts (direct source URL — no index redirect)
    await hoverThenClickNav('/app/settings/inventaire/source')
    await page.waitForURL(/\/app\/settings\/inventaire\/source/, { timeout: 15_000 })
    await assertNavSame('inventaire')
    const busyInventaireDuring = await sampleRouteSkeleton()
    await expect(page.locator('[data-testid="layout-content-skeleton"]')).toHaveCount(0, {
      timeout: 15_000,
    })

    // Revisit Stock — chunks warm, no route skeleton.
    await hoverThenClickNav('/app/settings/marques')
    await page.waitForURL(/\/app\/settings\/marques/, { timeout: 15_000 })
    await hoverThenClickNav('/app/settings/inventaire/source')
    await page.waitForURL(/\/app\/settings\/inventaire\/source/, { timeout: 15_000 })
    await assertNavSame('inventaire revisit')
    const busyInventaireRevisit = await sampleRouteSkeleton()

    // Back to Mon compte (revisit — no skeleton)
    await hoverThenClickNav('/app/settings/compte')
    await page.waitForURL(/\/app\/settings\/compte/, { timeout: 15_000 })
    await assertNavSame('compte revisit')
    const busyCompteRevisit = await sampleRouteSkeleton()

    const cls = await page.evaluate(() => (window as unknown as { __clsAccum?: number }).__clsAccum ?? 0)

    console.log(
      JSON.stringify({
        settingsNavRemount: false,
        busyMarques,
        busyCanaux,
        busyInventaireDuring,
        busyInventaireRevisit,
        busyCompteRevisit,
        cls,
      }),
    )

    expect(busyMarques, 'Marques after idle prefetch must not route-skeleton').toBe(0)
    expect(busyCanaux, 'tab switch within Marques must not skeleton').toBe(0)
    expect(busyInventaireRevisit, 'revisit Stock must not route-skeleton').toBe(0)
    expect(busyCompteRevisit, 'revisit Mon compte must not skeleton').toBe(0)
    expect(cls, `CLS=${cls}`).toBeLessThanOrEqual(0.001)
  })
})
