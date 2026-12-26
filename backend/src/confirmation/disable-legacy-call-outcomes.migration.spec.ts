import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const sql = readFileSync(
  join(__dirname, '../../prisma/migrations/20261222130000_disable_legacy_call_outcomes/migration.sql'),
  'utf8',
)

describe('20261222130000_disable_legacy_call_outcomes', () => {
  let tenantId = ''

  afterAll(async () => {
    if (tenantId) await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  it('disables the four legacy outcomes on a v2 object envelope without jsonb_array_length errors', async () => {
    tenantId = (
      await prisma.tenant.create({
        data: { name: `Legacy outcomes ${stamp}`, slug: `legacy-outcomes-${stamp}` },
      })
    ).id
    await prisma.tenantConfirmationSettings.create({
      data: {
        tenantId,
        callOutcomeRules: {
          v: 2,
          rules: [
            { outcome: 'rejected', label: 'Refus' },
            { outcome: 'no_answer', label: 'Pas de réponse', enabled: true },
            { outcome: 'out_of_zone', label: 'Hors zone', enabled: true },
          ],
        },
      },
    })

    const statements = sql
      .split(/;\s*\n/)
      .map((s) =>
        s
          .split('\n')
          .filter((line) => !/^\s*--/.test(line))
          .join('\n')
          .trim(),
      )
      .filter(Boolean)
    for (const stmt of statements) {
      await prisma.$executeRawUnsafe(stmt.endsWith(';') ? stmt : `${stmt};`)
    }

    const row = await prisma.tenantConfirmationSettings.findUniqueOrThrow({ where: { tenantId } })
    const rules = (row.callOutcomeRules as { rules: Array<{ outcome: string; enabled?: boolean }> }).rules
    expect(rules.find((r) => r.outcome === 'rejected')?.enabled).toBe(false)
    expect(rules.find((r) => r.outcome === 'no_answer')?.enabled).toBe(true)
    expect(rules.find((r) => r.outcome === 'out_of_zone')?.enabled).toBe(true)
  })
})
