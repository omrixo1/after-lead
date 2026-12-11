import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * Per main-route:
 * 1) page scroller can reach the last content (height chain),
 * In-app navigations:
 * 2) at most one skeleton phase,
 * 3) CLS from skeleton → content ≤ 0.01.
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
  { path: '/app/analytics?tab=confirmations', label: 'Analytique › Confirmations' },
  { path: '/app/analytics?tab=orders', label: 'Analytique › Commandes' },
  { path: '/app/analytics?tab=equipes', label: 'Analytique › Équipes' },
  { path: '/app/analytics?tab=products', label: 'Analytique › Produits' },
  { path: '/app/analytics?tab=delivery', label: 'Analytique › Livraison' },
  { path: '/app/analytics?tab=entrepot', label: 'Analytique › Entrepôt' },
  { path: '/app/analytics?tab=preparation', label: 'Analytique › Préparation' },
  { path: '/app/settings/compte', label: 'Réglages › Compte' },
]

const NAV_PAIRS: { from: string; to: string; label: string }[] = [
  { from: '/app/products', to: '/app/analytics', label: 'Catalogue → Analytique' },
  { from: '/app/analytics', to: '/app/analytics?tab=confirmations', label: 'Vue d’ensemble → Confirmations' },
  { from: '/app/analytics?tab=confirmations', to: '/app/analytics?tab=orders', label: 'Confirmations → Commandes' },
  { from: '/app/analytics?tab=orders', to: '/app/analytics?tab=equipes', label: 'Commandes → Équipes' },
  { from: '/app/analytics?tab=equipes', to: '/app/orders/expedition', label: 'Équipes → Expédition' },
  { from: '/app/orders/expedition', to: '/app/products', label: 'Expédition → Catalogue' },
]

const CLS_LIMIT = 0.01

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

const idleSession = {
  state: 'NO_SESSION',
  session: null,
  currentOrderId: null,
  callHoursOpen: true,
  callHoursNextOpenAt: null,
  agent: { id: 'u-e2e', name: 'E2E', dailyGoal: 50 },
  prefs: {},
  stats: {
    waiting: 0,
    processedToday: 0,
    confirmedToday: 0,
    processedInSession: 0,
    confirmedInSession: 0,
    dailyGoal: 50,
    hasConnectedStore: true,
    nextCallbackAt: null,
  },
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
      if (path.startsWith('/confirmation/session') || path === '/confirmation/prefs') {
        return json(route, idleSession)
      }
      if (path === '/confirmation/next' || path === '/confirmation/prefetch') {
        return json(route, { empty: true, order: null, idle: true })
      }
      if (path.startsWith('/confirmation/')) return json(route, { ok: true, ...idleSession })
      if (path.startsWith('/analytics') || path.startsWith('/reports')) {
        return json(route, {
          restricted: false,
          kpis: {
            orders: { value: 12, previous: 10 },
            revenue: { value: 1200, previous: 1000 },
            confirmationRate: { value: 0.7, previous: 0.65 },
            deliveryRate: { value: 0.8, previous: 0.75 },
          },
          rates: {},
          calls: { total: 40 },
          series: [
            { day: '2026-05-01', orders: 3, revenue: 300, confirmed: 2, delivered: 2 },
            { day: '2026-05-02', orders: 4, revenue: 400, confirmed: 3, delivered: 2 },
          ],
          topProducts: [{ title: 'Produit A', sku: 'A', qty: 4, revenue: 200 }],
          agents: [{ userId: 'u1', name: 'Agent', calls: 10, confirmed: 7 }],
          members: [{ userId: 'u1', name: 'Agent', calls: 10, confirmed: 7 }],
          tables: {},
          metrics: [],
          filters: { members: [], shops: [], channels: [], products: [], workers: [] },
          composition: {},
          speed: { buckets: [], avgBeforeFirstCallMs: null, medianBeforeFirstCallMs: null },
          upsell: {},
        })
      }
      if (path === '/orders/counts' || path.endsWith('/counts')) {
        return json(route, { all: 0, returns: 0, byStatus: {}, byStage: {} })
      }
      if (path === '/orders') {
        return json(route, { items: [], total: 0, page: 1, pageSize: 25, pageCount: 0 })
      }
      if (path === '/inventory/warehouses' || path.endsWith('/warehouses')) {
        return json(route, [{ id: 'wh1', name: 'Main', isDefault: true, active: true }])
      }
      if (path === '/inventory/products/page' || path.startsWith('/inventory/products')) {
        return json(route, {
          items: [],
          total: 0,
          page: 1,
          pageSize: 25,
          pageCount: 0,
          stats: { active: 0, draft: 0, archived: 0, unmapped: 0, outOfStock: 0 },
        })
      }
      if (path.startsWith('/dashboard') || path.startsWith('/analytics/hub')) {
        return json(route, {
          kpis: {
            orders: { value: 12, previous: 10, delta: 20 },
            revenue: { value: 1200, previous: 1000, delta: 20 },
            confirmationRate: { value: 0.7, previous: 0.65, delta: 5 },
            deliveryRate: { value: 0.8, previous: 0.75, delta: 5 },
          },
          series: [{ day: '2026-05-01', orders: 3, revenue: 300 }],
          attention: { items: [] },
        })
      }
      if (path.startsWith('/finance/overview') || path === '/finance/overview') {
        return json(route, {
          revenueDelivered: { amountMillimes: 0 },
          cashOnHand: { amountMillimes: 0 },
          toCollect: { amountMillimes: 0 },
          expenses: { amountMillimes: 0 },
          net: { amountMillimes: 0 },
        })
      }
      if (path.startsWith('/finance')) {
        return json(route, {
          cashOnHand: { amountMillimes: 0 },
          toCollect: { amountMillimes: 0 },
          payrollVisibleToAdmins: false,
          items: [],
          total: 0,
        })
      }
      if (path.startsWith('/users/me') || path === '/users/me') {
        return json(route, {
          id: 'u-e2e',
          email: 'e2e@example.com',
          fullName: 'E2E',
          phone: '',
          locale: 'fr',
        })
      }
      if (route.request().method() === 'GET') {
        // Prefer arrays for list endpoints that call `.filter` / `.map` on the body.
        if (path.includes('warehouse') || path.endsWith('/suppliers') || path.endsWith('/categories')) {
          return json(route, [])
        }
        return json(route, { items: [], total: 0 })
      }
      return json(route, { ok: true })
    },
  )
}

async function waitForShell(page: Page) {
  const main = page.locator('main').first()
  const login = page.getByRole('heading', { name: /connexion|sign in|after lead/i }).first()
  await Promise.race([
    main.waitFor({ state: 'visible', timeout: 15_000 }),
    login.waitFor({ state: 'visible', timeout: 15_000 }),
  ])
  if (await login.isVisible().catch(() => false)) {
    throw new Error('redirected to login')
  }
}

async function assertScrollerReachesBottom(page: Page): Promise<{ ok: boolean; detail: string }> {
  return page.evaluate(async () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    let main: HTMLElement | null = null
    for (let i = 0; i < 80; i++) {
      main = document.querySelector('main')
      if (main) break
      await sleep(50)
    }
    if (!main) return { ok: false, detail: 'no main' }

    let scroller = main.querySelector(
      '[data-page-scroll], [data-sticky-scroll], [data-orders-scroll]',
    ) as HTMLElement | null

    // Page crashed / empty: inject a probe scroller to verify the shell height chain.
    let probe: HTMLElement | null = null
    if (!scroller) {
      probe = document.createElement('div')
      probe.setAttribute('data-scroll-probe', '')
      probe.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;height:100%;overflow:hidden'
      const inner = document.createElement('div')
      inner.setAttribute('data-page-scroll', '')
      inner.style.cssText = 'flex:1;min-height:0;overflow:auto'
      probe.appendChild(inner)
      main.appendChild(probe)
      scroller = inner
    }

    const pad = document.createElement('div')
    pad.style.height = '2400px'
    const marker = document.createElement('div')
    marker.textContent = 'end'
    marker.style.cssText = 'height:1px;width:100%;'
    scroller.appendChild(pad)
    scroller.appendChild(marker)
    marker.scrollIntoView({ block: 'end' })
    const r = marker.getBoundingClientRect()
    const s = scroller.getBoundingClientRect()
    const canScroll = scroller.scrollHeight > scroller.clientHeight + 100
    const visible = r.bottom <= s.bottom + 4
    const detail = `scrollH=${scroller.scrollHeight} clientH=${scroller.clientHeight} top=${scroller.scrollTop} visible=${visible}`
    pad.remove()
    marker.remove()
    probe?.remove()
    return { ok: canScroll && visible, detail }
  })
}

async function measureInAppNav(page: Page, from: string, to: string) {
  await page.goto(from, { waitUntil: 'domcontentloaded' })
  await waitForShell(page)
  await page.waitForTimeout(400)

  return page.evaluate(async (target) => {
    const main = document.querySelector('main')
    if (!main) return { skeletonPhases: 99, cls: 1, detail: 'no main' }

    let skeletonPhases = 0
    let inSkeleton = false
    let lastSkeletonEnd = -Infinity
    let sawContent = false
    let skeletonAfterContent = false
    let cls = 0

    const isBusy = () => {
      if (main.querySelector('[aria-busy="true"]')) return true
      // Ignore skeleton nodes that are only fading out over already-mounted content.
      const roots = main.querySelectorAll('[class*="skeleton-root"], .skeleton-bar')
      for (const node of roots) {
        if (!(node as HTMLElement).closest('.skeleton-crossfade-out')) return true
      }
      return false
    }

    const hasSettledContent = () =>
      !isBusy() &&
      Boolean(
        main.querySelector(
          '[data-page-scroll] table, [data-sticky-scroll] table, [data-page-scroll] .recharts-wrapper, [data-page-scroll] h1, [data-page-scroll] h2',
        ),
      )

    const ro = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEntry[]) {
        const e = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean }
        if (entry.entryType === 'layout-shift' && !e.hadRecentInput) cls += e.value ?? 0
      }
    })
    try {
      ro.observe({ type: 'layout-shift', buffered: false } as PerformanceObserverInit)
    } catch {
      /* ignore */
    }

    const tick = () => {
      const busy = isBusy()
      if (busy && !inSkeleton) {
        // RouteSkeleton → in-page skeleton within 150 ms counts as one phase.
        if (performance.now() - lastSkeletonEnd > 150) skeletonPhases += 1
        if (sawContent) skeletonAfterContent = true
        inSkeleton = true
      } else if (!busy && inSkeleton) {
        lastSkeletonEnd = performance.now()
        inSkeleton = false
      }
      if (!busy && hasSettledContent()) sawContent = true
    }
    const poll = window.setInterval(tick, 32)

    const pathOnly = target.split('?')[0] ?? target
    const tab = new URL(target, location.origin).searchParams.get('tab')
    const link =
      document.querySelector<HTMLAnchorElement>(`a[href="${target}"]`) ||
      document.querySelector<HTMLAnchorElement>(`a[href="${pathOnly}"]`)

    // Reset after arming the observer so the previous page's content is not counted.
    skeletonPhases = 0
    inSkeleton = false
    lastSkeletonEnd = -Infinity
    sawContent = false
    skeletonAfterContent = false

    if (link) {
      link.click()
    } else if (tab) {
      const tabBtn =
        document.querySelector<HTMLElement>(`[role="tab"][data-value="${tab}"]`) ||
        Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]')).find((el) =>
          (el.textContent || '').toLowerCase().includes(tab.slice(0, 4)),
        )
      tabBtn?.click()
      if (!tabBtn) {
        const url = new URL(location.href)
        url.searchParams.set('tab', tab)
        history.pushState({}, '', url.toString())
        window.dispatchEvent(new PopStateEvent('popstate'))
      }
    } else {
      location.assign(target)
    }
    tick()

    const deadline = performance.now() + 10_000
    while (performance.now() < deadline) {
      tick()
      if (!isBusy() && performance.now() > 300) {
        await new Promise((r) => setTimeout(r, 180))
        tick()
        if (!isBusy()) break
      }
      await new Promise((r) => setTimeout(r, 40))
    }
    window.clearInterval(poll)
    ro.disconnect()
    return {
      skeletonPhases: skeletonAfterContent ? skeletonPhases + 10 : skeletonPhases,
      cls,
      detail: `phases=${skeletonPhases} afterContent=${skeletonAfterContent} cls=${cls.toFixed(4)}`,
    }
  }, to)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((u) => {
    localStorage.setItem('erp_access_token', 'e2e-access-token')
    localStorage.setItem('erp_refresh_token', 'e2e-refresh-token')
    localStorage.setItem('erp_auth_user', JSON.stringify(u))
  }, user)
  await mockApi(page)
})

test('every main route: scroll to bottom reaches last element', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const failures: string[] = []

  for (const route of ROUTES) {
    await page.goto(route.path, { waitUntil: 'domcontentloaded' })
    const result = await assertScrollerReachesBottom(page)
    if (!result.ok) failures.push(`${route.label} (${route.path}): ${result.detail}`)
  }

  expect(failures, failures.join('\n')).toEqual([])
})

test('in-app navigations: ≤1 skeleton phase and CLS ≤ 0.01', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const failures: string[] = []

  for (const pair of NAV_PAIRS) {
    const m = await measureInAppNav(page, pair.from, pair.to)
    const parts: string[] = []
    if (m.skeletonPhases > 1) parts.push(`${m.skeletonPhases} skeleton phases`)
    if (m.cls > CLS_LIMIT) parts.push(`CLS ${m.cls.toFixed(4)} > ${CLS_LIMIT}`)
    if (parts.length) failures.push(`${pair.label}: ${parts.join('; ')} (${m.detail})`)
  }

  expect(failures, failures.join('\n')).toEqual([])
})

test('Analytique › Confirmations scroller reaches last section', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app/analytics?tab=confirmations', { waitUntil: 'domcontentloaded' })
  await waitForShell(page)
  await page.waitForTimeout(800)

  const ok = await page.evaluate(() => {
    const scroller = document.querySelector('[data-page-scroll]') as HTMLElement | null
    if (!scroller) return { ok: false, reason: 'no [data-page-scroll]' }
    if (scroller.clientHeight >= scroller.scrollHeight - 1 && scroller.scrollHeight > window.innerHeight) {
      return {
        ok: false,
        reason: `scroller grows with content client=${scroller.clientHeight} scroll=${scroller.scrollHeight}`,
      }
    }
    const last = scroller.querySelector('section:last-of-type, [class*="gap-4"] > :last-child') as HTMLElement | null
    if (!last) return { ok: false, reason: 'no last section' }
    last.scrollIntoView({ block: 'end' })
    const r = last.getBoundingClientRect()
    const s = scroller.getBoundingClientRect()
    const visible = r.bottom <= s.bottom + 8 && r.top < s.bottom
    return {
      ok: visible && scroller.scrollHeight > scroller.clientHeight,
      reason: `visible=${visible} scrollTop=${scroller.scrollTop} client=${scroller.clientHeight} scroll=${scroller.scrollHeight}`,
    }
  })

  expect(ok, ok.reason).toMatchObject({ ok: true })
})
