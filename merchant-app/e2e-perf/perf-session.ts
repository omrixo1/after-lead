import { expect, type BrowserContext, type Page } from '@playwright/test'

/** Signs the seeded perf-e2e owner in and keeps every request on this machine. */
export async function signInPerfOwner(page: Page, context: BrowserContext) {
  await context.route(
    (url) => !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => route.abort(),
  )
  const login = await page.request.post('/api/auth/login', {
    data: { email: 'owner@perf-e2e.test', password: 'PerfE2e!2026Aa', cfTurnstileToken: 'e2e' },
  })
  expect(login.ok(), await login.text()).toBe(true)
  const { accessToken, user } = await login.json()
  await page.addInitScript(
    ([token, u]) => {
      if (localStorage.getItem('perf_seeded')) return
      localStorage.setItem('perf_seeded', '1')
      localStorage.setItem('erp_access_token', token as string)
      localStorage.setItem('erp_auth_user', u as string)
    },
    [accessToken, JSON.stringify(user)],
  )
}
