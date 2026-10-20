import { BackupRerouteService } from './backup-reroute.service'

/**
 * Étape 4 : nouvelles assignations d’un membre absent → remplaçants
 * disponibles en round-robin, journalisées ; sinon repli (null).
 */
describe('BackupRerouteService', () => {
  function makeService(opts: {
    intended: { available: boolean; absentAuto: boolean } | null
    backups: string[]
    availableUserIds: string[]
    logCount: number
  }) {
    const created: unknown[] = []
    const prisma = {
      membership: {
        findFirst: async () => opts.intended,
        findMany: async () => opts.availableUserIds.map((userId) => ({ userId })),
      },
      membershipBackup: {
        findMany: async () => opts.backups.map((backupUserId) => ({ backupUserId })),
      },
      assignmentRerouteLog: {
        count: async () => opts.logCount,
        create: async (args: unknown) => {
          created.push(args)
          return {}
        },
      },
    }
    return { svc: new BackupRerouteService(prisma as never), created }
  }

  it('membre présent : assignation inchangée, aucun journal', async () => {
    const { svc, created } = makeService({
      intended: { available: true, absentAuto: false },
      backups: ['b1'],
      availableUserIds: ['b1'],
      logCount: 0,
    })
    await expect(svc.resolveAssignee('t', 'o1', 'u1')).resolves.toEqual({
      userId: 'u1',
      rerouted: false,
    })
    expect(created).toHaveLength(0)
  })

  it('membre absent : remplaçant choisi et reroutage journalisé', async () => {
    const { svc, created } = makeService({
      intended: { available: false, absentAuto: false },
      backups: ['b1', 'b2'],
      availableUserIds: ['b1', 'b2'],
      logCount: 0,
    })
    await expect(svc.resolveAssignee('t', 'o1', 'u1')).resolves.toEqual({
      userId: 'b1',
      rerouted: true,
    })
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      data: { tenantId: 't', orderId: 'o1', fromUserId: 'u1', toUserId: 'b1', reason: 'ABSENT_MANUAL' },
    })
  })

  it('round-robin : le compteur du journal fait tourner les remplaçants', async () => {
    const { svc } = makeService({
      intended: { available: false, absentAuto: true },
      backups: ['b1', 'b2'],
      availableUserIds: ['b1', 'b2'],
      logCount: 3,
    })
    await expect(svc.resolveAssignee('t', 'o2', 'u1')).resolves.toEqual({
      userId: 'b2',
      rerouted: true,
    })
  })

  it('remplaçants indisponibles : repli (null), la règle normale décide', async () => {
    const { svc, created } = makeService({
      intended: { available: false, absentAuto: false },
      backups: ['b1'],
      availableUserIds: [],
      logCount: 0,
    })
    await expect(svc.resolveAssignee('t', 'o1', 'u1')).resolves.toEqual({
      userId: null,
      rerouted: false,
    })
    expect(created).toHaveLength(0)
  })

  it('absence automatique : raison ABSENT_AUTO dans le journal', async () => {
    const { svc, created } = makeService({
      intended: { available: false, absentAuto: true },
      backups: ['b1'],
      availableUserIds: ['b1'],
      logCount: 0,
    })
    await svc.resolveAssignee('t', 'o1', 'u1')
    expect(created[0]).toMatchObject({ data: { reason: 'ABSENT_AUTO' } })
  })
})
