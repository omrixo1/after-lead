import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { SalesChannelsService } from './sales-channels.service'
import { OrderIngestService } from '../apps/core/order-ingest.service'
import type { NormalizedOrder } from '../apps/core/normalized-order'
import { OrdersService } from '../orders/orders.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'Channels!2026Aa'
const email = `channels.${stamp}@example.com`

/**
 * Boutiques & canaux de vente : semis depuis Entreprise, ingestion qui
 * rattache canal+boutique, canal par défaut des commandes manuelles,
 * gardes de suppression et filtres de la liste des commandes.
 */
describe('Sales channels & boutiques', () => {
  let app: INestApplication
  let ingest: OrderIngestService
  let orders: OrdersService
  let base = ''
  let token = ''
  let tenantId = ''
  let userId = ''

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
    ingest = app.get(OrderIngestService)
    orders = app.get(OrdersService)

    const hash = await bcrypt.hash(password, 12)
    const tenant = await prisma.tenant.create({ data: { name: `CH ${stamp}`, slug: `ch-${stamp}` } })
    tenantId = tenant.id
    await prisma.tenantCompany.create({
      data: { tenantId, tradeName: 'Marque Test', legalName: 'Marque Test SARL', phone: '+21670000000', address: 'Tunis' },
    })
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    userId = user.id
    await prisma.membership.create({
      data: { userId: user.id, tenantId, role: MembershipRole.OWNER },
    })
    // Provisioning du tenant : le semis (boutique + canal Manuel) n'a plus
    // lieu sur les lectures, il est explicite comme en production.
    await app.get(SalesChannelsService).ensureDefaults(prisma as never, tenantId)
    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBe(201)
    token = login.body.access_token as string
  })

  afterAll(async () => {
    const { forceDeleteAuditLogs } = await import('../activity/audit-log-test-cleanup')
    await forceDeleteAuditLogs(prisma, { tenantId })
    await prisma.connectionRequest.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.orderEvent.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.salesChannel.deleteMany({ where: { tenantId } })
    await prisma.boutique.deleteMany({ where: { tenantId } })
    await prisma.appConnection.deleteMany({ where: { tenantId } })
    await prisma.tenantCompany.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { userId } })
    await prisma.authSession.deleteMany({ where: { userId } })
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('provisioning : boutique par défaut depuis Entreprise + canal Manuel système par défaut', async () => {
    const boutiques = await call('GET', '/sales-channels/boutiques')
    expect(boutiques.status).toBe(200)
    const items = boutiques.body.items as Array<Record<string, unknown>>
    expect(items).toHaveLength(1)
    expect(items[0]!.name).toBe('Marque Test')
    expect(items[0]!.isDefault).toBe(true)

    const channels = await call('GET', '/sales-channels/channels')
    const chItems = channels.body.items as Array<Record<string, unknown>>
    expect(chItems).toHaveLength(2)
    const manual = chItems.find((c) => c.integration === 'manual')
    const pos = chItems.find((c) => c.integration === 'pos')
    expect(manual?.name).toBe('Manuel')
    expect(manual?.isDefault).toBe(true)
    expect(manual?.isSystem).toBe(true)
    expect(manual?.hiddenFromFilters).toBe(false)
    expect(pos?.name).toBe('Point de vente')
    expect(pos?.isSystem).toBe(true)
    expect(pos?.isDefault).toBe(false)
    expect(channels.body.defaultChannelId).toBe(manual!.id)
  })

  it('ingestion : la commande adopte le canal créé depuis sa connexion', async () => {
    const connection = await prisma.appConnection.create({
      data: {
        tenantId,
        provider: 'shopify',
        name: 'ma-boutique.myshopify.com',
        externalAccountId: `ma-boutique-${stamp}.myshopify.com`,
        credentialsEnc: 'x',
        status: 'CONNECTED',
      },
    })
    const normalized: NormalizedOrder = {
      externalId: `ext-${stamp}`,
      externalNumber: '1001',
      createdAt: new Date(),
      currency: 'TND',
      total: 80,
      shippingFee: 7,
      isCod: true,
      customer: { name: 'Cliente Canal', phone: '+21622100187' },
      shipping: { city: 'La Marsa', address: 'Centre', governorate: 'Tunis' },
      lines: [{ title: 'Article', quantity: 1, unitPrice: 73 }],
      cancelled: false,
    }
    const result = await ingest.upsertFromNormalized({
      tenantId,
      connectionId: connection.id,
      source: 'shopify',
      order: normalized,
    })
    const channel = await prisma.salesChannel.findUnique({
      where: { connectionId: connection.id },
    })
    expect(channel).not.toBeNull()
    expect(channel!.name).toBe('ma-boutique.myshopify.com')
    const order = await prisma.order.findUniqueOrThrow({ where: { id: result.order.id } })
    expect(order.salesChannelId).toBe(channel!.id)
    expect(order.boutiqueId).toBe(channel!.boutiqueId)

    // Filtres de la liste des commandes.
    const byChannel = await orders.list({ tenantId, salesChannelId: channel!.id })
    expect(byChannel.items.some((o) => o.id === order.id)).toBe(true)
    expect(byChannel.items[0]!.salesChannel?.id).toBe(channel!.id)
    expect(byChannel.items[0]!.boutique?.id).toBe(channel!.boutiqueId)
    // Shopify: each connection gets its own boutique (not the workspace default).
    const boutique = await prisma.boutique.findFirstOrThrow({ where: { id: channel!.boutiqueId } })
    expect(boutique.isDefault).toBe(false)
    expect(boutique.name).toBe('ma-boutique.myshopify.com')
    const byBoutique = await orders.list({ tenantId, boutiqueId: boutique.id })
    expect(byBoutique.items.some((o) => o.id === order.id)).toBe(true)
    const other = await orders.list({ tenantId, salesChannelId: channel!.id, boutiqueId: 'introuvable' })
    expect(other.items).toHaveLength(0)
  })

  it('« Séparer en boutique dédiée » : aperçu sans écriture, canal déplacé, historique intact sauf demande explicite', async () => {
    const shared = await call('POST', '/sales-channels/boutiques', { name: 'Multi-canaux' })
    const sharedId = shared.body.id as string
    const chX = await call('POST', '/sales-channels/channels', {
      name: 'Canal X',
      boutiqueId: sharedId,
      integration: 'woocommerce',
    })
    const chY = await call('POST', '/sales-channels/channels', {
      name: 'Canal Y',
      boutiqueId: sharedId,
      integration: 'woocommerce',
    })
    const idX = chX.body.id as string
    const idY = chY.body.id as string
    const old = await prisma.order.create({
      data: {
        tenantId,
        boutiqueId: sharedId,
        salesChannelId: idX,
        source: 'manual',
        externalId: `sep-${stamp}`,
        externalNumber: '#SEP1',
        status: 'PENDING',
        currency: 'TND',
        total: 10,
        shippingFee: 0,
        isCod: true,
        customerName: 'Hist',
        customerPhone: '+21622000111',
        shippingCity: 'La Marsa',
        shippingAddress: 'x',
        shippingGov: 'Tunis',
        lines: [],
      },
    })

    const preview = await call('POST', `/sales-channels/channels/${idX}/separate`, { dryRun: true })
    expect(preview.status).toBeLessThan(300)
    expect(preview.body.historyOrders).toBe(1)
    expect(preview.body.channelsInSource).toBe(2)
    expect((await prisma.salesChannel.findUniqueOrThrow({ where: { id: idX } })).boutiqueId).toBe(sharedId)

    const done = await call('POST', `/sales-channels/channels/${idX}/separate`, { name: 'Boutique X' })
    expect(done.status).toBeLessThan(300)
    const moved = await prisma.salesChannel.findUniqueOrThrow({ where: { id: idX } })
    expect(moved.boutiqueId).toBe(done.body.boutiqueId)
    expect(moved.boutiqueId).not.toBe(sharedId)
    expect(done.body.movedOrders).toBe(0)
    // History is never rewritten silently.
    expect((await prisma.order.findUniqueOrThrow({ where: { id: old.id } })).boutiqueId).toBe(sharedId)
    // Nothing left to separate for the remaining channel.
    expect((await call('POST', `/sales-channels/channels/${idY}/separate`, {})).status).toBe(400)
    // Manual / POS stay in place.
    const manual = await prisma.salesChannel.findFirstOrThrow({ where: { tenantId, integration: 'manual' } })
    expect((await call('POST', `/sales-channels/channels/${manual.id}/separate`, {})).status).toBe(400)
  })

  it('aperçu connexion : KPI, série 14 jours et activité du canal', async () => {
    const channel = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, integration: 'shopify' },
    })
    const res = await call('GET', `/sales-channels/channels/${channel.id}/overview`)
    expect(res.status).toBe(200)
    const kpis = res.body.kpis as Record<string, unknown>
    expect(kpis.ordersToday).toBe(1)
    expect(kpis.productsSynced).toBe(0)
    const daily = res.body.daily as Array<{ count: number }>
    expect(daily).toHaveLength(14)
    expect(daily.reduce((s, d) => s + d.count, 0)).toBeGreaterThanOrEqual(1)
    const activity = res.body.activity as Array<Record<string, unknown>>
    expect(activity.some((a) => a.kind === 'order' && String(a.label).includes('1001'))).toBe(true)
    const connection = res.body.connection as Record<string, unknown>
    expect(connection.status).toBe('CONNECTED')
    const health = res.body.health as Record<string, unknown>
    expect(health.permissions).toBe('ok')
  })

  it('commandes entrantes : l’étape choisie pour le canal est utilisée par l’ingestion', async () => {
    const channel = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, integration: 'shopify' },
    })
    const stage = await prisma.orderStage.create({
      data: {
        tenantId,
        name: 'Entrée prioritaire',
        color: '#334155',
        globalStatus: 'PENDING',
        position: 99,
        enabled: true,
        hidden: false,
      },
    })

    // Étape d’un autre statut → refusée.
    const confirmedStage = await prisma.orderStage.create({
      data: {
        tenantId,
        name: 'Confirmées test',
        color: '#334155',
        globalStatus: 'CONFIRMED',
        position: 98,
        enabled: true,
        hidden: false,
      },
    })
    const bad = await call('PATCH', `/sales-channels/channels/${channel.id}`, {
      incomingStageId: confirmedStage.id,
    })
    expect(bad.status).toBe(400)

    const ok = await call('PATCH', `/sales-channels/channels/${channel.id}`, {
      incomingStageId: stage.id,
    })
    expect(ok.status).toBe(200)

    const connection = await prisma.appConnection.findFirstOrThrow({
      where: { tenantId, provider: 'shopify' },
    })
    const result = await ingest.upsertFromNormalized({
      tenantId,
      connectionId: connection.id,
      source: 'shopify',
      order: {
        externalId: `ext-stage-${stamp}`,
        externalNumber: '1002',
        createdAt: new Date(),
        currency: 'TND',
        total: 30,
        shippingFee: 0,
        isCod: true,
        customer: { name: 'Cliente Étape', phone: '+21622100191' },
        shipping: { city: 'La Marsa', address: 'Centre', governorate: 'Tunis' },
        lines: [{ title: 'Article', quantity: 1, unitPrice: 30 }],
        cancelled: false,
      },
    })
    const order = await prisma.order.findUniqueOrThrow({ where: { id: result.order.id } })
    expect(order.stageId).toBe(stage.id)

    // Vue détaillée : candidates + choix exposés.
    const overview = await call('GET', `/sales-channels/channels/${channel.id}/overview`)
    expect(overview.status).toBe(200)
    const incoming = overview.body.incomingStages as Array<Record<string, unknown>>
    expect(incoming.some((s) => s.id === stage.id)).toBe(true)
    expect((overview.body.channel as Record<string, unknown>).incomingStageId).toBe(stage.id)
  })

  it('commande manuelle : canal par défaut, puis canal explicite (et sa boutique)', async () => {
    const boutiques = await call('GET', '/sales-channels/boutiques')
    const defaultBoutique = (boutiques.body.items as Array<Record<string, unknown>>)[0]!

    const createdB = await call('POST', '/sales-channels/boutiques', { name: 'Marque B' })
    expect(createdB.status).toBe(201)
    const boutiqueB = createdB.body.id as string

    const createdC = await call('POST', '/sales-channels/channels', {
      name: 'Instagram',
      boutiqueId: boutiqueB,
      integration: 'shopify',
    })
    expect(createdC.status).toBe(201)
    const channelB = createdC.body.id as string

    const lines = [{ title: 'Article', quantity: 1, unitPrice: 40 }]
    const manualDefault = await orders.createManual(tenantId, userId, {
      customerName: 'Cliente Manuelle',
      customerPhone: '+21622100188',
      shippingGov: 'Tunis',
      shippingCity: 'La Marsa',
      total: 40,
      lines,
    })
    const manualRow = await prisma.order.findUniqueOrThrow({ where: { id: manualDefault.id } })
    const defaultChannel = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, isDefault: true },
    })
    expect(manualRow.salesChannelId).toBe(defaultChannel.id)
    expect(manualRow.boutiqueId).toBe(defaultBoutique.id)

    const manualExplicit = await orders.createManual(tenantId, userId, {
      customerName: 'Cliente Insta',
      customerPhone: '+21622100189',
      shippingGov: 'Tunis',
      shippingCity: 'La Marsa',
      total: 40,
      salesChannelId: channelB,
      lines,
    })
    const explicitRow = await prisma.order.findUniqueOrThrow({ where: { id: manualExplicit.id } })
    expect(explicitRow.salesChannelId).toBe(channelB)
    expect(explicitRow.boutiqueId).toBe(boutiqueB)

    // Définir ce canal par défaut → la commande manuelle suivante le suit.
    const setDef = await call('POST', `/sales-channels/channels/${channelB}/default`)
    expect(setDef.status).toBe(201)
    const manualNext = await orders.createManual(tenantId, userId, {
      customerName: 'Cliente Suivante',
      customerPhone: '+21622100190',
      shippingGov: 'Tunis',
      shippingCity: 'La Marsa',
      total: 40,
      lines,
    })
    const nextRow = await prisma.order.findUniqueOrThrow({ where: { id: manualNext.id } })
    expect(nextRow.salesChannelId).toBe(channelB)
  })

  it('suppression boutique bloquée avec explication (canaux, puis commandes, puis défaut)', async () => {
    // Boutique B a un canal → bloquée.
    const boutiqueB = await prisma.boutique.findFirstOrThrow({ where: { tenantId, name: 'Marque B' } })
    const blockedByChannel = await call('DELETE', `/sales-channels/boutiques/${boutiqueB.id}`)
    expect(blockedByChannel.status).toBe(400)
    expect(String(blockedByChannel.body.message)).toContain('canal')

    // Boutique par défaut avec commandes → bloquée.
    const defaultBoutique = await prisma.boutique.findFirstOrThrow({
      where: { tenantId, isDefault: true },
    })
    const blockedDefault = await call('DELETE', `/sales-channels/boutiques/${defaultBoutique.id}`)
    expect(blockedDefault.status).toBe(400)

    // Boutique vide non défaut → supprimée.
    const empty = await call('POST', '/sales-channels/boutiques', { name: 'Éphémère' })
    const deleted = await call('DELETE', `/sales-channels/boutiques/${empty.body.id as string}`)
    expect(deleted.status).toBe(200)
    expect(await prisma.boutique.findUnique({ where: { id: empty.body.id as string } })).toBeNull()
  })

  it('options légères : boutiques + canaux pour filtres et formulaire', async () => {
    const res = await call('GET', '/sales-channels/options')
    expect(res.status).toBe(200)
    expect((res.body.boutiques as unknown[]).length).toBeGreaterThanOrEqual(2)
    expect((res.body.channels as unknown[]).length).toBeGreaterThanOrEqual(3)
  })

  it('suppression : le canal par défaut est bloqué', async () => {
    const currentDefault = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, isDefault: true },
    })
    const res = await call('DELETE', `/sales-channels/channels/${currentDefault.id}`, {
      mode: 'delete',
    })
    expect(res.status).toBe(400)
    expect(String(res.body.message)).toContain('canal par défaut')
    expect(
      await prisma.salesChannel.findUnique({ where: { id: currentDefault.id } }),
    ).not.toBeNull()
  })

  it('suppression sans commandes : boutique déconnectée, demande annulée, audit', async () => {
    const connection = await prisma.appConnection.create({
      data: {
        tenantId,
        provider: 'shopify',
        name: 'delete-me.myshopify.com',
        externalAccountId: `delete-me-${stamp}.myshopify.com`,
        credentialsEnc: 'x',
        status: 'CONNECTED',
      },
    })
    const boutique = await prisma.boutique.findFirstOrThrow({
      where: { tenantId, isDefault: true },
    })
    const created = await call('POST', '/sales-channels/channels', {
      name: 'À supprimer',
      boutiqueId: boutique.id,
      integration: 'shopify',
      connectionId: connection.id,
    })
    expect(created.status).toBe(201)
    const channelId = created.body.id as string
    const request = await prisma.connectionRequest.create({
      data: {
        tenantId,
        provider: 'shopify',
        externalAccountId: connection.externalAccountId,
        status: 'REQUESTED',
        requestedById: userId,
        connectionId: connection.id,
      },
    })

    // Sans confirmation de déconnexion → refusé.
    const refused = await call('DELETE', `/sales-channels/channels/${channelId}`, {
      mode: 'delete',
    })
    expect(refused.status).toBe(400)
    expect(String(refused.body.message)).toContain('déconnexion')

    const res = await call('DELETE', `/sales-channels/channels/${channelId}`, {
      mode: 'delete',
      acknowledgeDisconnect: true,
    })
    expect(res.status).toBe(200)
    expect(res.body.action).toBe('deleted')
    expect(await prisma.salesChannel.findUnique({ where: { id: channelId } })).toBeNull()

    // La boutique est déconnectée (jeton : credentials illisibles → wipe local).
    const conn = await prisma.appConnection.findUniqueOrThrow({ where: { id: connection.id } })
    expect(conn.status).toBe('DISCONNECTED')

    // La demande en attente liée au canal est annulée.
    const reqRow = await prisma.connectionRequest.findUniqueOrThrow({
      where: { id: request.id },
    })
    expect(reqRow.status).toBe('CANCELLED')
    expect(reqRow.cancelledAt).not.toBeNull()

    const audit = await prisma.auditLog.findFirst({
      where: { tenantId, action: 'sales_channel.deleted', entityId: channelId },
    })
    expect(audit).not.toBeNull()
    expect(audit!.actorUserId).toBe(userId)
  })

  it('archivage avec commandes : attribution conservée, masqué, restaurable', async () => {
    const channel = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, integration: 'shopify', name: 'ma-boutique.myshopify.com' },
    })
    const before = await prisma.order.count({ where: { tenantId, salesChannelId: channel.id } })
    expect(before).toBeGreaterThan(0)

    // Suppression dure refusée avec commandes.
    const hard = await call('DELETE', `/sales-channels/channels/${channel.id}`, {
      mode: 'delete',
      acknowledgeDisconnect: true,
    })
    expect(hard.status).toBe(400)
    expect(String(hard.body.message)).toContain('Archivez')

    const res = await call('DELETE', `/sales-channels/channels/${channel.id}`, {
      mode: 'archive',
      acknowledgeDisconnect: true,
    })
    expect(res.status).toBe(200)
    expect(res.body.action).toBe('archived')

    const row = await prisma.salesChannel.findUniqueOrThrow({ where: { id: channel.id } })
    expect(row.archivedAt).not.toBeNull()
    expect(row.active).toBe(false)
    // Les commandes gardent leur canal.
    expect(
      await prisma.order.count({ where: { tenantId, salesChannelId: channel.id } }),
    ).toBe(before)

    // Masqué des listes par défaut et des options, visible sous Archivés.
    const list = await call('GET', '/sales-channels/channels')
    expect(
      (list.body.items as Array<Record<string, unknown>>).some((c) => c.id === channel.id),
    ).toBe(false)
    const archived = await call('GET', '/sales-channels/channels?archived=only')
    expect(
      (archived.body.items as Array<Record<string, unknown>>).some((c) => c.id === channel.id),
    ).toBe(true)
    const options = await call('GET', '/sales-channels/options')
    expect(
      (options.body.channels as Array<Record<string, unknown>>).some((c) => c.id === channel.id),
    ).toBe(false)

    // Restauration.
    const restored = await call('POST', `/sales-channels/channels/${channel.id}/restore`)
    expect(restored.status).toBe(201)
    const after = await prisma.salesChannel.findUniqueOrThrow({ where: { id: channel.id } })
    expect(after.archivedAt).toBeNull()

    for (const auditAction of ['sales_channel.archived', 'sales_channel.restored']) {
      const rows = await prisma.auditLog.findMany({
        where: {
          tenantId,
          action: auditAction,
          OR: [{ entityId: channel.id }, { targetId: channel.id }],
        },
      })
      expect(rows.length).toBeGreaterThan(0)
    }
  })

  it('transfert puis suppression : les commandes changent de canal (et de boutique)', async () => {
    const source = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, name: 'Instagram' },
    })
    const target = await prisma.salesChannel.findFirstOrThrow({
      where: { tenantId, name: 'Manuel' },
    })
    // La source est le canal par défaut depuis le test des commandes
    // manuelles : remettre le défaut sur la cible avant de transférer.
    const setDef = await call('POST', `/sales-channels/channels/${target.id}/default`)
    expect(setDef.status).toBe(201)

    const before = await prisma.order.count({ where: { tenantId, salesChannelId: source.id } })
    expect(before).toBeGreaterThan(0)

    const res = await call('DELETE', `/sales-channels/channels/${source.id}`, {
      mode: 'transfer',
      targetChannelId: target.id,
    })
    expect(res.status).toBe(200)
    expect(res.body.action).toBe('transferred')
    expect(res.body.movedCount).toBe(before)
    expect(await prisma.salesChannel.findUnique({ where: { id: source.id } })).toBeNull()

    const moved = await prisma.order.findMany({
      where: { tenantId, salesChannelId: target.id },
      select: { boutiqueId: true },
    })
    expect(moved.length).toBeGreaterThanOrEqual(before)
    expect(moved.every((o) => o.boutiqueId === target.boutiqueId)).toBe(true)

    for (const auditAction of ['sales_channel.orders_transferred', 'sales_channel.deleted']) {
      const rows = await prisma.auditLog.findMany({
        where: {
          tenantId,
          action: auditAction,
          OR: [{ entityId: source.id }, { targetId: source.id }],
        },
      })
      expect(rows.length).toBeGreaterThan(0)
    }
  })
})
