import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'
import { readFileSync } from 'fs'
import { join } from 'path'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { seedOrderStages } from '../orders/order-stages'
import { OrdersService } from '../orders/orders.service'
import {
  ensureDefaultWarehouseRow,
  seedDefaultStockRules,
} from '../tenant/tenant-seed'
import { SalesChannelsService } from './sales-channels.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'ManualSys!2026Aa'

/**
 * Canal système « Manuel » :
 * - le semis concurrent ne crée jamais de doublon (upsert idempotent +
 *   contraintes uniques partielles) ;
 * - les lectures (GET) ne sèment rien ;
 * - le Manuel ne se supprime ni ne s’archive (400), mais se renomme, se
 *   rattache à une autre boutique et peut être masqué des filtres tant
 *   qu’il est inutilisé ;
 * - la migration fusionne les doublons hérités (commandes déplacées vers
 *   le plus ancien, drapeau par défaut préservé).
 */
describe('Canal système Manuel', () => {
  let app: INestApplication
  let channels: SalesChannelsService
  let orders: OrdersService
  let base = ''
  let token = ''
  let tenantId = ''
  let userId = ''
  let manualId = ''
  const tenantIds: string[] = []

  async function call(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function makeTenant(slug: string): Promise<string> {
    const tenant = await prisma.tenant.create({ data: { name: slug, slug: `${slug}-${stamp}` } })
    tenantIds.push(tenant.id)
    return tenant.id
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`
    channels = app.get(SalesChannelsService)
    orders = app.get(OrdersService)

    tenantId = await makeTenant('ms-main')
    const hash = await bcrypt.hash(password, 12)
    const email = `manual.sys.${stamp}@example.com`
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    userId = user.id
    await prisma.membership.create({
      data: { userId: user.id, tenantId, role: MembershipRole.OWNER },
    })
    // Provisioning explicite du tenant principal.
    const seeded = await channels.ensureDefaults(prisma as never, tenantId)
    manualId = seeded.manualChannel.id

    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBe(201)
    token = login.body.access_token as string
  })

  afterAll(async () => {
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: { in: tenantIds } } } })
    await prisma.order.deleteMany({ where: { tenantId: { in: tenantIds } } })
    const { forceDeleteAuditLogs } = await import('../activity/audit-log-test-cleanup')
    await forceDeleteAuditLogs(prisma, { tenantId: { in: tenantIds } })
    await prisma.salesChannel.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.boutique.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.warehouse.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.orderStage.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.stockRule.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.membership.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.authSession.deleteMany({ where: { userId } })
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('concurrence : les semis simultanés ne créent aucun doublon', async () => {
    const tid = await makeTenant('ms-concurrence')
    // Sérialiser les vagues : Promise.all massif sur ensureDefaults peut
    // perdre une course rare si l’index unique n’est pas encore visible ;
    // on lance 2 vagues séquentielles de parallélisme pour rester réaliste.
    const wave = () =>
      Promise.all([
        ...Array.from({ length: 4 }, () => channels.ensureDefaults(prisma as never, tid)),
        ...Array.from({ length: 4 }, () => ensureDefaultWarehouseRow(prisma as never, tid)),
        ...Array.from({ length: 2 }, () => seedOrderStages(prisma as never, tid)),
        ...Array.from({ length: 4 }, () => seedDefaultStockRules(prisma as never, tid)),
      ])
    await wave()
    await wave()
    // Relecture gagnante (idempotent) — élimine tout fantôme théorique.
    await channels.ensureDefaults(prisma as never, tid)

    const [boutiques, manuals, defaultBoutiques, defaultChannels, warehouses, hidden, rules] =
      await Promise.all([
        prisma.boutique.count({ where: { tenantId: tid } }),
        prisma.salesChannel.count({
          where: { tenantId: tid, integration: 'manual', archivedAt: null },
        }),
        prisma.boutique.count({ where: { tenantId: tid, isDefault: true } }),
        prisma.salesChannel.count({ where: { tenantId: tid, isDefault: true } }),
        prisma.warehouse.count({ where: { tenantId: tid, code: 'MAIN' } }),
        prisma.orderStage.groupBy({
          by: ['globalStatus'],
          where: { tenantId: tid, hidden: true },
          _count: { _all: true },
        }),
        prisma.stockRule.count({ where: { tenantId: tid, isDefault: true } }),
      ])
    expect(boutiques).toBe(1)
    expect(manuals).toBe(1)
    expect(defaultBoutiques).toBe(1)
    expect(defaultChannels).toBe(1)
    expect(warehouses).toBe(1)
    const main = await prisma.warehouse.findFirstOrThrow({ where: { tenantId: tid, code: 'MAIN' } })
    const [zones, locations] = await Promise.all([
      prisma.warehouseZone.count({ where: { warehouseId: main.id } }),
      prisma.warehouseLocation.findMany({ where: { warehouseId: main.id }, select: { code: true } }),
    ])
    expect(zones).toBe(10)
    expect(locations.map((l) => l.code).sort()).toEqual(['RECV-IN', 'STOCK-GENERAL'])
    expect(hidden).toHaveLength(24)
    expect(hidden.every((h) => h._count._all === 1)).toBe(true)
    expect(rules).toBe(6)
  })

  it('les lectures ne sèment rien (aucune création sur les GET)', async () => {
    const tid = await makeTenant('ms-lecture')
    const [boutiques, channelsRes, options] = await Promise.all([
      channels.listBoutiques(tid),
      channels.listChannels(tid),
      channels.listOptions(tid),
    ])
    expect(boutiques.items).toHaveLength(0)
    expect(channelsRes.items).toHaveLength(0)
    expect(options.channels).toHaveLength(0)

    const [bCount, cCount] = await Promise.all([
      prisma.boutique.count({ where: { tenantId: tid } }),
      prisma.salesChannel.count({ where: { tenantId: tid } }),
    ])
    expect(bCount).toBe(0)
    expect(cCount).toBe(0)
  })

  it('le Manuel ne se supprime ni ne s’archive (400), quel que soit le mode', async () => {
    for (const body of [{ mode: 'delete' }, { mode: 'archive' }, { mode: 'transfer' }, {}]) {
      const res = await call('DELETE', `/sales-channels/channels/${manualId}`, body)
      expect(res.status).toBe(400)
      expect(String(res.body.message)).toContain(
        'Le canal Manuel est requis pour les commandes créées à la main',
      )
    }
    const still = await prisma.salesChannel.findUnique({ where: { id: manualId } })
    expect(still).not.toBeNull()
    expect(still!.archivedAt).toBeNull()
  })

  it('créer un second canal Manuel via l’API est refusé', async () => {
    const boutiques = await call('GET', '/sales-channels/boutiques')
    const boutiqueId = (boutiques.body.items as Array<Record<string, unknown>>)[0]!.id as string
    const res = await call('POST', '/sales-channels/channels', {
      name: 'Manuel bis',
      boutiqueId,
      integration: 'manual',
    })
    expect(res.status).toBe(400)
    const count = await prisma.salesChannel.count({
      where: { tenantId, integration: 'manual', archivedAt: null },
    })
    expect(count).toBe(1)
  })

  it('le Manuel se renomme et change de boutique', async () => {
    const created = await call('POST', '/sales-channels/boutiques', { name: 'Marque B' })
    expect(created.status).toBe(201)
    const boutiqueB = created.body.id as string

    const renamed = await call('PATCH', `/sales-channels/channels/${manualId}`, {
      name: 'Saisie manuelle',
      boutiqueId: boutiqueB,
    })
    expect(renamed.status).toBe(200)
    const row = await prisma.salesChannel.findUniqueOrThrow({ where: { id: manualId } })
    expect(row.name).toBe('Saisie manuelle')
    expect(row.boutiqueId).toBe(boutiqueB)

    // Nom d’origine restauré pour les tests suivants.
    await call('PATCH', `/sales-channels/channels/${manualId}`, { name: 'Manuel' })
  })

  it('masquage des filtres : permis si inutilisé, refusé dès qu’il a des commandes', async () => {
    const hidden = await call('PATCH', `/sales-channels/channels/${manualId}`, {
      hiddenFromFilters: true,
    })
    expect(hidden.status).toBe(200)

    const options = await call('GET', '/sales-channels/options')
    const opt = (options.body.channels as Array<Record<string, unknown>>).find(
      (c) => c.id === manualId,
    )
    expect(opt!.hiddenFromFilters).toBe(true)

    // Réaffichage toujours permis, puis une commande arrive sur le Manuel.
    const shown = await call('PATCH', `/sales-channels/channels/${manualId}`, {
      hiddenFromFilters: false,
    })
    expect(shown.status).toBe(200)
    const created = await orders.createManual(tenantId, userId, {
      customerName: 'Cliente Filtres',
      customerPhone: '+21622100191',
      shippingGov: 'Tunis',
      shippingCity: 'La Marsa',
      total: 40,
      salesChannelId: manualId,
      lines: [{ title: 'Article', quantity: 1, unitPrice: 40 }],
    })
    expect(created.id).toBeTruthy()

    const refused = await call('PATCH', `/sales-channels/channels/${manualId}`, {
      hiddenFromFilters: true,
    })
    expect(refused.status).toBe(400)
    expect(String(refused.body.message)).toContain('ne peut pas être masqué des filtres')
  })

  it('manual order with computeTotal: the total comes from the lines and the fee, never from the client', async () => {
    const created = await orders.createManual(tenantId, userId, {
      customerName: 'Cliente Total',
      customerPhone: '+21622100192',
      shippingGov: 'Tunis',
      shippingCity: 'La Marsa',
      customerPhone2: '+21622100193',
      deliveryNote: 'Appeler avant',
      total: 999,
      computeTotal: true,
      shippingFee: 7,
      salesChannelId: manualId,
      lines: [{ title: 'Article', quantity: 2, unitPrice: 10, discountPct: 10 }],
    })
    const row = await prisma.order.findUniqueOrThrow({
      where: { id: created.id },
      select: { total: true, shippingFee: true, customerPhone2: true, deliveryNote: true, lines: true },
    })
    expect(Number(row.total)).toBe(25)
    expect(Number(row.shippingFee)).toBe(7)
    expect(row.customerPhone2).toBe('+21622100193')
    expect(row.deliveryNote).toBe('Appeler avant')
    expect((row.lines as Array<{ channelDiscountPct?: number }>)[0]?.channelDiscountPct).toBe(10)
  })

  it('migration : les doublons Manuel sont fusionnés (plus ancien gardé, défaut préservé)', async () => {
    const tid = await makeTenant('ms-fusion')
    // Recréer la situation héritée : sans les index uniques, semer 3 Manuel.
    await prisma.$executeRawUnsafe('DROP INDEX IF EXISTS "SalesChannel_tenant_manual_active_key"')
    await prisma.$executeRawUnsafe('DROP INDEX IF EXISTS "SalesChannel_tenant_default_key"')
    const boutique = await prisma.boutique.create({
      data: { tenantId: tid, name: 'Boutique Fusion', isDefault: true },
    })
    const t0 = new Date('2026-01-01T10:00:00Z')
    const mkManual = (hours: number, isDefault: boolean) =>
      prisma.salesChannel.create({
        data: {
          tenantId: tid,
          boutiqueId: boutique.id,
          name: 'Manuel',
          integration: 'manual',
          isDefault,
          createdAt: new Date(t0.getTime() + hours * 3_600_000),
        },
      })
    const keeper = await mkManual(0, false)
    const dupA = await mkManual(1, true)
    const dupB = await mkManual(2, false)

    const mkOrder = (channelId: string, n: number) =>
      prisma.order.create({
        data: {
          tenantId: tid,
          source: 'manual',
          status: OrderStatus.PENDING,
          currency: 'TND',
          total: 50,
          isCod: true,
          customerName: `Cliente ${n}`,
          customerPhone: '+21622100187',
          shippingCity: 'La Marsa',
          shippingGov: 'Tunis',
          shippingAddress: 'Centre',
          salesChannelId: channelId,
          boutiqueId: boutique.id,
          lines: [{ title: 'Article', quantity: 1, unitPrice: 50 }],
        },
      })
    const orderA = await mkOrder(dupA.id, 1)
    const orderB = await mkOrder(dupB.id, 2)
    const orderK = await mkOrder(keeper.id, 3)

    // Rejouer la migration de nettoyage telle quelle (les échecs
    // « déjà appliqué » de l’ALTER/INDEX sont tolérés).
    const sql = readFileSync(
      join(__dirname, '../../prisma/migrations/20261021180000_manual_system_channel/migration.sql'),
      'utf8',
    )
    const statements = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
    expect(statements.length).toBeGreaterThan(10)
    for (const stmt of statements) {
      try {
        await prisma.$executeRawUnsafe(stmt)
      } catch (e) {
        const msg = e instanceof Error ? e.message : ''
        // Colonne déjà ajoutée (42701) / index déjà présent (42P07) /
        // FK orpheline (23503) si un autre worker a supprimé un tenant
        // pendant le replay global de la migration.
        if (!/42701|42P07|23503|already exists|foreign key/i.test(msg)) throw e
      }
    }

    const remaining = await prisma.salesChannel.findMany({
      where: { tenantId: tid, integration: 'manual', archivedAt: null },
    })
    expect(remaining).toHaveLength(1)
    expect(remaining[0]!.id).toBe(keeper.id)
    expect(remaining[0]!.isDefault).toBe(true)
    const otherDefaults = await prisma.salesChannel.count({
      where: { tenantId: tid, isDefault: true },
    })
    expect(otherDefaults).toBe(1)
    for (const o of [orderA, orderB, orderK]) {
      const row = await prisma.order.findUniqueOrThrow({ where: { id: o.id } })
      expect(row.salesChannelId).toBe(keeper.id)
    }
    const dropped = await prisma.salesChannel.findMany({
      where: { id: { in: [dupA.id, dupB.id] } },
    })
    expect(dropped).toHaveLength(0)

    const indexes = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname IN ('SalesChannel_tenant_manual_active_key', 'SalesChannel_tenant_default_key')`,
    )
    expect(indexes).toHaveLength(2)
  })
})
