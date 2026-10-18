import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

/**
 * Garde-fou : aucun `order.update({ data: { status` hors OrderTransitionService.
 * Les creates avec status initial et les specs/mocks restent autorisés.
 */
const ROOT = join(__dirname, '..')
const ALLOW = new Set([
  join(__dirname, 'order-transition.service.ts'),
  join(__dirname, 'order-status-write.lint.spec.ts'),
])

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.endsWith('.spec.ts') || name.endsWith('.e2e.spec.ts')) {
      continue
    }
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (name.endsWith('.ts')) out.push(p)
  }
  return out
}

describe('lint: Order.status writes', () => {
  it('no direct order.update status outside OrderTransitionService', () => {
    const files = walk(ROOT)
    const offenders: string[] = []
    const patterns = [
      /order\.update\([\s\S]{0,200}?data:\s*\{[\s\S]{0,120}?\bstatus\s*:/,
      /\.order\.update\([\s\S]{0,200}?\{\s*status\s*:/,
      /data:\s*\{\s*status:\s*OrderStatus\./,
      /data:\s*\{\s*status:\s*['"]CONFIRMED['"]/,
      /data:\s*\{\s*status:\s*['"]CANCELLED['"]/,
      /data:\s*\{\s*status:\s*['"]SHIPPED['"]/,
      /data:\s*\{\s*status:\s*appliedStatus/,
    ]

    for (const file of files) {
      if (ALLOW.has(file)) continue
      if (file.includes(`${join('orders', 'order-transition.service.ts')}`)) continue
      const src = readFileSync(file, 'utf8')
      // Ignore OrderStatusHistory / create / where filters
      if (!src.includes('order.update') && !src.includes('.order.update')) continue
      for (const re of patterns) {
        if (re.test(src)) {
          // Allow create-only and non-Order models (product, connection…)
          const snippets = src.split(/order\.update/)
          for (let i = 1; i < snippets.length; i++) {
            const chunk = snippets[i]!.slice(0, 400)
            if (/\bstatus\s*:/.test(chunk) && !/fromStatus|toStatus|OrderStatusHistory/.test(chunk)) {
              offenders.push(`${file} :: ${chunk.slice(0, 120).replace(/\s+/g, ' ')}`)
            }
          }
          break
        }
      }
    }

    expect(offenders).toEqual([])
  })
})
