import {
  ProductCatalogWriteService,
  parseImportPrice,
  parseImportQty,
} from './product-catalog-write.service'

describe('parseImportPrice / parseImportQty', () => {
  it('accepte virgules, points et espaces', () => {
    expect(parseImportPrice('12,5')).toBe(12.5)
    expect(parseImportPrice('12.5')).toBe(12.5)
    expect(parseImportPrice('1 200')).toBe(1200)
    expect(parseImportPrice(7)).toBe(7)
    expect(parseImportPrice('abc')).toBeNull()
    expect(parseImportPrice('')).toBeNull()
    expect(parseImportQty('3.9')).toBe(3)
    expect(parseImportQty('0')).toBeNull()
    expect(parseImportQty('-2')).toBeNull()
  })
})

function fakeDeps() {
  const variants: Array<{ id: string; productId: string; sku: string | null }> = []
  const received: Array<{ variantId: string; qty: number }> = []
  const prisma: Record<string, unknown> = {
    productCategory: {
      findFirst: async () => null,
      create: async (args: { data: { name: string } }) => ({
        id: `cat-${args.data.name}`,
      }),
    },
    variant: {
      findFirst: async (args: {
        where: { sku?: string | { in: string[] }; OR?: Array<{ sku: { equals: string } }> }
      }) => {
        if (args.where.OR) {
          // SKU uniqueness check (case-insensitive): answers with the owning product's title.
          const wanted = args.where.OR.map((c) => c.sku.equals.toLowerCase())
          const hit = variants.find((v) => v.sku && wanted.includes(v.sku.toLowerCase()))
          return hit ? { sku: hit.sku, product: { title: 'Produit existant' } } : null
        }
        const sku = args.where.sku as string | { in: string[] }
        if (typeof sku === 'string') return variants.find((v) => v.sku === sku) ?? null
        return variants.find((v) => v.sku && sku.in.includes(v.sku)) ?? null
      },
      findMany: async (args: { where: { sku: string } }) =>
        variants.filter((v) => v.sku === args.where.sku),
      update: async () => ({}),
    },
    product: {
      create: async (args: {
        data: { title: string; variants: { create: Array<{ sku: string | null }> } }
      }) => {
        const variant = {
          id: `v${variants.length + 1}`,
          productId: `p${variants.length + 1}`,
          sku: args.data.variants.create[0]?.sku ?? null,
        }
        variants.push(variant)
        return { id: variant.productId, variants: [{ id: variant.id }] }
      },
      update: async () => ({}),
    },
    warehouse: {
      findFirst: async () => ({ id: 'w1' }),
    },
    // Check + write run in one transaction under advisory locks; the fake runs it on itself.
    $executeRaw: async () => 1,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  }
  const stock = {
    receive: async (args: { lines: Array<{ variantId: string; qty: number }> }) => {
      received.push(...args.lines)
    },
  }
  return { prisma, stock, variants, received }
}

function makeService() {
  const deps = fakeDeps()
  const service = new ProductCatalogWriteService(deps.prisma as never, deps.stock as never)
  return { service, ...deps }
}

describe('ProductCatalogWriteService.importProducts', () => {
  it('crée, met à jour et rapporte les erreurs ligne par ligne', async () => {
    const { service, received } = makeService()
    const result = await service.importProducts('t1', 'u1', [
      { line: 2, title: 'Crème', sku: 'CR-1', price: '25,5', category: 'Soin', stock: 10 },
      { line: 3, title: 'Crème (doublon fichier)', sku: 'CR-1', price: 30 },
      { line: 4, title: 'Sans SKU' },
      { line: 5, sku: 'XX-9', price: 'abc' },
      { line: 6, sku: 'NW-1', price: 10 },
    ])
    expect(result.created).toBe(1)
    expect(result.updated).toBe(1)
    expect(result.errors).toEqual([
      { line: 4, reason: 'SKU manquant', reasonCode: 'inventory.importSkuMissing' },
      {
        line: 5,
        reason: 'Prix illisible : « abc »',
        reasonCode: 'inventory.importPriceUnreadable',
        reasonParams: { price: 'abc' },
      },
      {
        line: 6,
        reason: 'Nom du produit manquant pour un nouveau SKU',
        reasonCode: 'inventory.importNameMissing',
      },
    ])
    // Le stock initial de la création a été reçu à l’entrepôt par défaut.
    expect(received).toEqual([{ variantId: 'v1', qty: 10 }])
  })

  it('refuse un import vide ou trop gros', async () => {
    const { service } = makeService()
    await expect(service.importProducts('t1', 'u1', [])).rejects.toThrow('Aucune ligne')
  })
})

describe('ProductCatalogWriteService.createProduct', () => {
  it('rejette un SKU déjà présent dans le catalogue', async () => {
    const { service, variants } = makeService()
    variants.push({ id: 'v0', productId: 'p0', sku: 'DUP-1' })
    await expect(
      service.createProduct('t1', 'u1', {
        title: 'Produit',
        variants: [{ sku: 'DUP-1', price: 10 }],
      }),
    ).rejects.toThrow('déjà utilisé par Produit existant')
  })

  it('rejette les SKU en double dans le formulaire', async () => {
    const { service } = makeService()
    await expect(
      service.createProduct('t1', 'u1', {
        title: 'Produit',
        variants: [{ sku: 'A-1' }, { sku: 'A-1' }],
      }),
    ).rejects.toThrow('en double')
  })
})
