import { OrderWorkflowService } from './order-workflow.service'

describe('OrderWorkflowService — stage nameI18n', () => {
  function makeService() {
    const writes: Array<{ op: string; data: Record<string, unknown> }> = []
    const stageRow = (data: Record<string, unknown>) => ({
      id: 'st1',
      name: 'En attente',
      nameI18n: {},
      description: '',
      color: '#d97706',
      globalStatus: 'PENDING',
      position: 10,
      enabled: true,
      isDefault: false,
      hidden: false,
      teamAccess: [],
      ...data,
    })
    const tx = {
      orderStage: {
        updateMany: async () => ({ count: 0 }),
        create: async ({ data }: { data: Record<string, unknown> }) => {
          writes.push({ op: 'create', data })
          return stageRow(data)
        },
        update: async ({ data }: { data: Record<string, unknown> }) => {
          writes.push({ op: 'update', data })
          return stageRow(Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)))
        },
      },
    }
    const prisma = {
      orderStage: {
        findFirst: async () => stageRow({}),
        aggregate: async () => ({ _max: { position: 10 } }),
      },
      $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx),
    }
    return { svc: new OrderWorkflowService(prisma as never, {} as never), writes }
  }

  it('stores only trimmed fr/en/ar overrides on create and returns them', async () => {
    const { svc, writes } = makeService()
    const out = await svc.create('t1', {
      name: 'Rappel',
      nameI18n: { en: '  Call back ', ar: '', de: 'x' },
      color: '#d97706',
      globalStatus: 'PENDING',
    })
    expect(writes[0].data.nameI18n).toEqual({ en: 'Call back' })
    expect(out.nameI18n).toEqual({ en: 'Call back' })
  })

  it('leaves overrides untouched on update when not sent, clears them when sent empty', async () => {
    const { svc, writes } = makeService()
    await svc.update('t1', 'st1', { description: 'x' })
    expect(writes[0].data.nameI18n).toBeUndefined()
    await svc.update('t1', 'st1', { nameI18n: { fr: ' ', en: '' } })
    expect(writes[1].data.nameI18n).toEqual({})
  })
})
