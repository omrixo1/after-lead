import { PresenceCron } from './presence.cron'

/**
 * Étape 4 : le job marque absents (absentAuto) les membres dont le
 * heartbeat dépasse le délai, uniquement pour les tenants activés.
 */
describe('PresenceCron.markIdleMembersAbsent', () => {
  it('applique le cutoff par tenant et retourne le total', async () => {
    const calls: Array<{ where: unknown; data: unknown }> = []
    const prisma = {
      tenantPresenceSetting: {
        findMany: async () => [
          { tenantId: 't1', idleMinutes: 15 },
          { tenantId: 't2', idleMinutes: 30 },
        ],
      },
      membership: {
        updateMany: async (args: { where: unknown; data: unknown }) => {
          calls.push(args)
          return { count: 2 }
        },
      },
    }
    const cron = new PresenceCron(prisma as never)
    const now = new Date('2026-10-20T12:00:00Z')
    await expect(cron.markIdleMembersAbsent(now)).resolves.toBe(4)

    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatchObject({
      data: { available: false, absentAuto: true },
      where: { tenantId: 't1', available: true, disabledAt: null },
    })
    const cutoff1 = (calls[0]!.where as { lastSeenAt: { lt: Date } }).lastSeenAt.lt
    expect(cutoff1.toISOString()).toBe('2026-10-20T11:45:00.000Z')
    const cutoff2 = (calls[1]!.where as { lastSeenAt: { lt: Date } }).lastSeenAt.lt
    expect(cutoff2.toISOString()).toBe('2026-10-20T11:30:00.000Z')
  })

  it('aucun tenant activé : rien à faire', async () => {
    const prisma = {
      tenantPresenceSetting: { findMany: async () => [] },
      membership: {
        updateMany: async () => {
          throw new Error('ne doit pas être appelé')
        },
      },
    }
    const cron = new PresenceCron(prisma as never)
    await expect(cron.markIdleMembersAbsent(new Date())).resolves.toBe(0)
  })
})
