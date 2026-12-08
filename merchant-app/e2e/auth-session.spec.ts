import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'

/**
 * Cookie session: reload / multi-tab / silent refresh / logout / remember-me.
 * API fully mocked — never hits the real backend.
 */

const user = {
  id: 'u-auth-e2e',
  email: 'auth-e2e@example.com',
  isSuperAdmin: false,
  tenantId: 't-auth-e2e',
  membershipRole: 'OWNER',
  roles: [] as string[],
  fullName: 'Auth E2E',
  tenantName: 'Auth E2E Co',
  tenantSlug: 'auth-e2e',
}

const REFRESH = 'e2e-refresh-token-abcdefgh'
const CSRF = 'e2e-csrf-token-abcdefgh'
const ACCESS = 'e2e-access-token-1'
const ACCESS_NEXT = 'e2e-access-token-2'

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

async function writeAuthCookies(
  context: BrowserContext,
  opts: { rememberMe?: boolean; refresh?: string; csrf?: string } = {},
) {
  const rememberMe = opts.rememberMe !== false
  const expires = rememberMe ? Math.floor(Date.now() / 1000) + 2_592_000 : undefined
  await context.addCookies([
    {
      name: 'erp_rt',
      value: opts.refresh ?? REFRESH,
      domain: '127.0.0.1',
      path: '/api',
      httpOnly: true,
      sameSite: 'Strict',
      ...(expires ? { expires } : {}),
    },
    {
      name: 'erp_csrf',
      value: opts.csrf ?? CSRF,
      domain: '127.0.0.1',
      path: '/',
      sameSite: 'Strict',
      ...(expires ? { expires } : {}),
    },
    {
      name: 'erp_persist',
      value: rememberMe ? '1' : '0',
      domain: '127.0.0.1',
      path: '/',
      sameSite: 'Strict',
      ...(expires ? { expires } : {}),
    },
  ])
}

async function hasRefreshCookie(context: BrowserContext): Promise<boolean> {
  const cookies = await context.cookies()
  return cookies.some((c) => c.name === 'erp_rt' && c.value.length >= 16)
}

type MockOpts = {
  accessOnRefresh?: string
  expireAccessOnce?: boolean
}

async function mockAuthApi(page: Page, opts: MockOpts = {}) {
  let meCalls = 0
  const refreshAccess = opts.accessOnRefresh ?? ACCESS_NEXT
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.slice('/api'.length)
      const method = route.request().method()
      const context = page.context()

      if (path === '/auth/login' && method === 'POST') {
        const body = (route.request().postDataJSON() ?? {}) as { rememberMe?: boolean }
        await writeAuthCookies(context, { rememberMe: body.rememberMe !== false })
        return json(route, { access_token: ACCESS, expiresIn: 2, user })
      }
      if (path === '/auth/refresh' && method === 'POST') {
        if (!(await hasRefreshCookie(context))) {
          return json(route, { message: 'no session' }, 401)
        }
        const headers = route.request().headers()
        const csrfHdr = headers['x-csrf-token']
        if (csrfHdr && csrfHdr !== CSRF) {
          return json(route, { message: 'csrf' }, 401)
        }
        await writeAuthCookies(context, { csrf: CSRF })
        return json(route, { access_token: refreshAccess, expiresIn: 3600, user })
      }
      if (path === '/auth/logout' && method === 'POST') {
        await context.clearCookies()
        return json(route, {})
      }
      if (path === '/auth/me') {
        meCalls += 1
        if (opts.expireAccessOnce && meCalls === 1) {
          return json(route, { message: 'expired' }, 401)
        }
        return json(route, user)
      }
      if (path === '/orders/counts') {
        return json(route, { all: 0, returns: 0, byStatus: {}, byStage: {} })
      }
      if (path === '/orders') {
        return json(route, { items: [], total: 0, page: 1, pageSize: 25, pageCount: 0 })
      }
      if (path === '/users/me/preferences') {
        return json(route, {
          weeklyDigest: true,
          securityAlerts: true,
          locale: 'fr',
          appearance: {},
          clientPrefs: {},
          clientPrefsEnabled: false,
        })
      }
      return json(route, { message: `not mocked ${path}` }, 404)
    },
  )
}

async function expectAppShell(page: Page) {
  await expect(page).toHaveURL(/\/app/, { timeout: 20_000 })
  await expect(page.locator('#login-remember')).toHaveCount(0)
}

test.describe('auth session cookies', () => {
  test('login → reload → still logged in', async ({ page }) => {
    await mockAuthApi(page)
    await page.goto('/login')
    await expect(page.locator('#login-remember')).toBeVisible({ timeout: 20_000 })

    await page.locator('#login-email').fill(user.email)
    await page.locator('#login-password').fill('password12')
    await page.locator('button[type="submit"]').first().click()

    await expectAppShell(page)
    expect(await page.evaluate(() => document.cookie)).toContain('erp_csrf=')

    await page.reload()
    await expectAppShell(page)
    const readable = await page.evaluate(() => document.cookie)
    expect(readable).not.toMatch(/(?:^|;\s*)erp_rt=/)
    expect(readable).toContain('erp_csrf=')
  })

  test('seeded session → second tab → both work', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await mockAuthApi(page)
    await writeAuthCookies(context)
    await page.goto('/app')
    await expectAppShell(page)

    const page2 = await context.newPage()
    await mockAuthApi(page2)
    await page2.goto('/app')
    await expectAppShell(page2)

    await page.reload()
    await page2.reload()
    await expectAppShell(page)
    await expectAppShell(page2)
    await context.close()
  })

  test('expired access token → silent refresh keeps the session', async ({ page, context }) => {
    await mockAuthApi(page, { expireAccessOnce: true, accessOnRefresh: ACCESS_NEXT })
    await writeAuthCookies(context)
    await page.goto('/app')
    await expectAppShell(page)
  })

  test('logout → reload → login page', async ({ page, context }) => {
    await mockAuthApi(page)
    await writeAuthCookies(context)
    await page.goto('/app')
    await expectAppShell(page)

    await page.evaluate(async () => {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    })
    await context.clearCookies()
    await page.goto('/app')
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 })
    await page.reload()
    await expect(page).toHaveURL(/\/login/)
    await expect(page.locator('#login-remember')).toBeVisible()
  })

  test('remember-me off → new browser context has no session', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await mockAuthApi(page)
    await writeAuthCookies(context, { rememberMe: false })
    await page.goto('/app')
    await expectAppShell(page)

    await context.close()
    const next = await browser.newContext()
    const page2 = await next.newPage()
    await mockAuthApi(page2)
    await page2.goto('/app')
    await expect(page2).toHaveURL(/\/login/, { timeout: 20_000 })
    await next.close()
  })
})
