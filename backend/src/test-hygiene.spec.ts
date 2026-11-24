/**
 * Hygiène : aucun script ni test ne doit pouvoir modifier les paramètres (wmsEnabled, reservationMode, …)
 * d'un tenant réel.
 *  - Jest ne démarre jamais hors base locale *_test (jest.setup-env.js).
 *  - Chaque spec qui écrit TenantInventorySettings crée son propre tenant.
 *  - Chaque script qui écrit TenantInventorySettings refuse de tourner hors base locale.
 */
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

const WRITE = /tenantInventorySettings\.(update|updateMany|upsert)\(/
const SRC = __dirname
const SCRIPTS = join(__dirname, '..', 'scripts')

function walk(dir: string, accept: (f: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, accept, out)
    else if (accept(full)) out.push(full)
  }
  return out
}

describe('test hygiene — real tenant settings are never written', () => {
  it('every spec writing TenantInventorySettings creates its own tenant', () => {
    const offenders = walk(SRC, (f) => f.endsWith('.spec.ts') && !f.endsWith('test-hygiene.spec.ts'))
      .filter((f) => WRITE.test(readFileSync(f, 'utf8')))
      .filter((f) => !/tenant\.(create|upsert)\(/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('every script writing TenantInventorySettings refuses non-local databases', () => {
    const offenders = walk(SCRIPTS, (f) => f.endsWith('.ts'))
      .filter((f) => !f.includes(`${join('scripts', 'lib')}`))
      .filter((f) => WRITE.test(readFileSync(f, 'utf8')))
      .filter((f) => !/assertLocalDatabaseHost\(|assertTestDatabase\(/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
