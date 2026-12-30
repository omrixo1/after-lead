import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

describe('handler permission lint', () => {
  it('fails if a controller handler has no @Permission / @Public / @OwnerOnly', () => {
    const script = join(__dirname, '../../scripts/scan-handler-permissions.mjs')
    const out = execFileSync(process.execPath, [script, '--fail'], { encoding: 'utf8' })
    const summary = JSON.parse(out) as { missing: number; total: number }
    expect(summary.missing).toBe(0)
    expect(summary.total).toBeGreaterThan(700)
  })
})
