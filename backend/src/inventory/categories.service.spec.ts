import { CategoriesService } from './categories.service'

type Cat = {
  id: string
  tenantId: string
  name: string
  parentId: string | null
  imageUrl: string | null
  archivedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const NOW = new Date('2026-10-01T10:00:00Z')

function cat(partial: Partial<Cat> & Pick<Cat, 'id' | 'name'>): Cat {
  return {
    tenantId: 't1',
    parentId: null,
    imageUrl: null,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  }
}

function fakePrisma(initial: Cat[]) {
  const store = [...initial]
  return {
    store,
    productCategory: {
      findMany: async () => [...store].sort((a, b) => a.name.localeCompare(b.name)),
      findFirst: async (args: { where: { id: string } }) =>
        store.find((c) => c.id === args.where.id) ?? null,
      create: async (args: { data: Omit<Cat, 'id' | 'createdAt' | 'updatedAt'> }) => {
        const created = cat({
          id: `c${store.length + 1}`,
          name: args.data.name,
          parentId: args.data.parentId ?? null,
        })
        store.push(created)
        return created
      },
      update: async (args: { where: { id: string }; data: Partial<Cat> }) => {
        const found = store.find((c) => c.id === args.where.id)!
        Object.assign(found, args.data)
        return found
      },
    },
    product: {
      groupBy: async () => [
        { categoryId: 'c1', _count: { _all: 3 } },
        { categoryId: 'c2', _count: { _all: 1 } },
      ],
      count: async () => 2,
      updateMany: async (args: { where: { id: { in: string[] } } }) => ({
        count: args.where.id.in.length,
      }),
    },
  }
}

function makeService(prisma: ReturnType<typeof fakePrisma>) {
  return new CategoriesService(prisma as never, {} as never, { get: () => undefined } as never)
}

describe('CategoriesService.list', () => {
  it('renvoie les catégories avec le nombre de produits rattachés', async () => {
    const service = makeService(
      fakePrisma([cat({ id: 'c1', name: 'Soin' }), cat({ id: 'c2', name: 'Maquillage' })]),
    )
    const rows = await service.list('t1')
    expect(rows.find((r) => r.id === 'c1')?.productsCount).toBe(3)
    expect(rows.find((r) => r.id === 'c2')?.productsCount).toBe(1)
  })
})

describe('CategoriesService.create / update', () => {
  it('refuse un nom vide et un parent inexistant', async () => {
    const service = makeService(fakePrisma([]))
    await expect(service.create('t1', { name: '  ' })).rejects.toThrow('requis')
    await expect(service.create('t1', { name: 'X', parentId: 'nope' })).rejects.toThrow(
      'introuvable',
    )
  })

  it('refuse les cycles parentaux à la mise à jour', async () => {
    const service = makeService(
      fakePrisma([
        cat({ id: 'c1', name: 'A' }),
        cat({ id: 'c2', name: 'B', parentId: 'c1' }),
        cat({ id: 'c3', name: 'C', parentId: 'c2' }),
      ]),
    )
    await expect(service.update('t1', 'c1', { parentId: 'c3' })).rejects.toThrow('boucle')
    await expect(service.update('t1', 'c1', { parentId: 'c1' })).rejects.toThrow('propre parent')
  })
})

describe('CategoriesService.assign', () => {
  it('assigne en masse et refuse les catégories archivées', async () => {
    const service = makeService(
      fakePrisma([
        cat({ id: 'c1', name: 'Active' }),
        cat({ id: 'c2', name: 'Vieille', archivedAt: NOW }),
      ]),
    )
    await expect(service.assign('t1', ['p1', 'p2'], 'c1')).resolves.toEqual({ updated: 2 })
    await expect(service.assign('t1', ['p1'], 'c2')).rejects.toThrow('archivée')
    await expect(service.assign('t1', [], 'c1')).rejects.toThrow('Aucun produit')
  })
})
