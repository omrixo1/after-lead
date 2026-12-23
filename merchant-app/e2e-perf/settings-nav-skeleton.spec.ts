import { expect, test, type Page } from '@playwright/test'

import { signInPerfOwner } from './perf-session'

const rowBoxes = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, height: r.height }
    }),
  )

test('settings nav skeleton rows sit exactly where the real items land', async ({ page, context }) => {
  await signInPerfOwner(page, context)

  // Keep the permissions pending so the skeleton stays on screen.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/team/my-access*', async (route) => {
    await held
    await route.continue()
  })

  await page.goto('/app/settings/compte')
  await expect(page.getByTestId('settings-nav-skeleton-row').first()).toBeVisible()
  // The boot skeleton and the in-app one must agree: measure once the layout has settled.
  await page.waitForTimeout(800)
  const skeleton = await rowBoxes(page, 'settings-nav-skeleton-row')

  release()
  await expect(page.getByTestId('settings-nav-item').first()).toBeVisible()
  await page.waitForTimeout(1200) // past the entrance stagger
  const real = await rowBoxes(page, 'settings-nav-item')

  expect(skeleton.length).toBe(real.length)
  real.forEach((row, i) => {
    expect(Math.abs(row.top - skeleton[i]!.top), `row ${i} top`).toBeLessThan(1)
    expect(skeleton[i]!.height, `row ${i} skeleton height`).toBe(28)
    expect(row.height, `row ${i} item height`).toBe(28)
  })
})
