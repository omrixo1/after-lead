import fs from 'node:fs/promises'

import { expect, test, type CDPSession, type Page } from '@playwright/test'

import { signInPerfOwner } from './perf-session'

/**
 * Budget: no long task over {@link LIMIT_MS} while loading Home or changing route.
 * `PERF_PROFILE=1` (with `PERF_NO_MINIFY=1`) also writes the top CPU costs per page to
 * tmp/perf-profile.txt (repo root).
 */
const LIMIT_MS = 100
const PROFILE = Boolean(process.env.PERF_PROFILE)

const ROUTES = [
  { name: 'Orders', path: '/app/orders' },
  { name: 'Calls to confirm', path: '/app/orders/confirmation' },
  { name: 'Preparation', path: '/app/wms/preparation' },
  { name: 'Stock', path: '/app/products/inventory' },
  { name: 'Calendar', path: '/app/calendar' },
  { name: 'Home (return)', path: '/app' },
]

type Sample = { name: string; longTasks: number[]; maxFrame: number }

async function armObservers(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[]; __frame: number }
    w.__long = []
    w.__frame = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__long.push(Math.round(entry.duration))
    }).observe({ type: 'longtask', buffered: true })
    let last = performance.now()
    const tick = (now: number) => {
      w.__frame = Math.max(w.__frame, now - last)
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

async function settle(page: Page) {
  // The app keeps an SSE stream open, so « network idle » never happens.
  await page.locator('main').waitFor()
  await page
    .waitForFunction(() => !document.querySelector('main [aria-busy="true"]'), undefined, { timeout: 20_000 })
    .catch(() => {})
  await page.waitForTimeout(2500)
}

const read = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __long: number[]; __frame: number }
    const out = { longTasks: [...w.__long], maxFrame: Math.round(w.__frame) }
    w.__long.length = 0
    w.__frame = 0
    return out
  })

type CpuProfile = {
  nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }[]
  samples: number[]
  timeDeltas: number[]
}

/** Top self-time functions and top inclusive React components. */
function topCosts(profile: CpuProfile): string {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]))
  const parent = new Map<number, number>()
  for (const n of profile.nodes) for (const child of n.children ?? []) parent.set(child, n.id)
  const self = new Map<string, number>()
  const chains = new Map<string, number>()
  const inclusive = new Map<string, number>()
  profile.samples.forEach((id, i) => {
    const us = profile.timeDeltas[i] ?? 0
    const frame = byId.get(id)!.callFrame
    if (['(idle)', '(program)', '(root)'].includes(frame.functionName)) return
    const key = `${frame.functionName || '(anonymous)'} ${frame.url.split('/').pop() ?? ''}:${frame.lineNumber}`
    self.set(key, (self.get(key) ?? 0) + us)
    const chain: string[] = []
    for (let at: number | undefined = id; at !== undefined && chain.length < 8; at = parent.get(at)) {
      const f = byId.get(at)!.callFrame
      chain.push(`${f.functionName || '(anon)'}@${(f.url.split('/').pop() ?? '').replace(/-[\w-]{8}\.js$/, '')}:${f.lineNumber}`)
    }
    chains.set(chain.join(' < '), (chains.get(chain.join(' < ')) ?? 0) + us)
    const seen = new Set<string>()
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const name = byId.get(at)!.callFrame.functionName
      if (/^[A-Z][a-z]\w+$/.test(name)) seen.add(name)
    }
    for (const name of seen) inclusive.set(name, (inclusive.get(name) ?? 0) + us)
  })
  const top = (map: Map<string, number>, n: number) =>
    [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `    ${(v / 1000).toFixed(0).padStart(5)} ms  ${k}`)
  return ['  self:', ...top(self, 12), '  components (inclusive):', ...top(inclusive, 15), '  stacks:', ...top(chains, 14)].join('\n')
}

test(`no long task over ${LIMIT_MS} ms across the main routes (2 000 orders)`, async ({ page, context }) => {
  await signInPerfOwner(page, context)
  await armObservers(page)

  const cdp: CDPSession | null = PROFILE ? await context.newCDPSession(page) : null
  if (process.env.PERF_CPU) {
    const throttle = await context.newCDPSession(page)
    await throttle.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.PERF_CPU) })
  }
  const profiles: string[] = []
  const samples: Sample[] = []
  const measure = async (name: string, action: () => Promise<unknown>) => {
    if (cdp) {
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
      await cdp.send('Profiler.start')
    }
    await action()
    await settle(page)
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop')
      profiles.push(`## ${name}\n${topCosts(profile as unknown as CpuProfile)}`)
    }
    samples.push({ name, ...(await read(page)) })
    if (process.env.PERF_SHOTS) {
      await page.screenshot({ path: `../tmp/perf-${name.replace(/\W+/g, '-')}.png` })
      await read(page)
    }
  }

  await measure('Home (cold load)', () => page.goto('/app'))
  for (const route of ROUTES) {
    await measure(route.name, async () => {
      const link = page.locator(`nav a[href="${route.path}"], aside a[href="${route.path}"]`).first()
      if (await link.isVisible()) await link.click()
      else {
        await page.evaluate((to) => {
          window.history.pushState({}, '', to)
          window.dispatchEvent(new PopStateEvent('popstate'))
        }, route.path)
      }
      await page.waitForURL((url) => url.pathname === route.path)
    })
    if (route.name === 'Calls to confirm') {
      // The order panel (customer, address, outcome picker) only mounts inside a session.
      // A session left open by an earlier run is resumed: end it so the start is measured.
      const start = page.getByRole('button', { name: /Démarrer la session|Start session/ }).first()
      const end = page.getByRole('button', { name: /Terminer la session|End session/ }).first()
      await expect(start.or(end).first()).toBeVisible()
      if (await end.isVisible()) {
        await end.click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
      }
      await measure('Start call session', () => start.click())
    }
  }

  const report = samples
    .map((s) => {
      const worst = Math.max(0, ...s.longTasks)
      return `${s.name.padEnd(18)} long tasks: ${String(s.longTasks.length).padStart(2)}  worst: ${String(worst).padStart(4)} ms  total: ${String(s.longTasks.reduce((a, b) => a + b, 0)).padStart(5)} ms  max frame: ${s.maxFrame} ms`
    })
    .join('\n')
  // eslint-disable-next-line no-console
  console.log(`[perf]\n${report}`)
  await fs.mkdir('../tmp', { recursive: true })
  if (PROFILE) await fs.writeFile('../tmp/perf-profile.txt', `${report}\n\n${profiles.join('\n\n')}\n`)

  const over = samples.filter((s) => s.longTasks.some((ms) => ms > LIMIT_MS))
  expect(over.map((s) => `${s.name}: ${s.longTasks.join(', ')} ms`)).toEqual([])
})
