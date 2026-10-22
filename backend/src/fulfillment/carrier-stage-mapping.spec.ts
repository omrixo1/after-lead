import { BadRequestException } from '@nestjs/common'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { resolveStageAssignment } from '../orders/order-stages'
import { CarrierStageMappingService } from './carrier-stage-mapping.service'

/**
 * Intégration (base de test) : correspondance statut transporteur → étape.
 * - priorités : brut du compte > statut du compte > défaut toutes sociétés ;
 * - supprimer l’étape mappée supprime le mapping (cascade) et la résolution
 *   retombe sur le défaut, puis `resolveStageAssignment` (utilisée par
 *   OrderTransitionService) rend l’étape par défaut du statut.
 */
const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const service = new CarrierStageMappingService(prisma as never)

let tenantId = ''
let accountId = ''
let carrierAccountId = ''
let shippedDefault = ''
let shippedCustom = ''
let shippedTenantDefault = ''
let failedDefault = ''
let failedCustom = ''

async function makeStage(name: string, globalStatus: OrderStatus, position: number, isDefault = false) {
  const row = await prisma.orderStage.create({
    data: { tenantId, name, color: '#888888', globalStatus, position, isDefault },
  })
  return row.id
}

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: `CSM ${stamp}`, slug: `csm-${stamp}` } })
  tenantId = tenant.id
  const account = await prisma.fulfillmentAccount.create({
    data: {
      tenantId,
      provider: 'shipper',
      name: 'Shipper test',
      credentialsEnc: 'enc:test',
    },
  })
  accountId = account.id
  const carrierAccount = await prisma.carrierAccount.create({
    data: { tenantId, carrierKey: 'intigo', name: 'Intigo test', credentialsEnc: 'enc:test' },
  })
  carrierAccountId = carrierAccount.id
  shippedDefault = await makeStage('Expédiée', OrderStatus.SHIPPED, 10, true)
  shippedCustom = await makeStage('Expédiée transporteur', OrderStatus.SHIPPED, 11)
  shippedTenantDefault = await makeStage('Expédiée sociétés', OrderStatus.SHIPPED, 12)
  failedDefault = await makeStage('Échec livraison', OrderStatus.DELIVERY_FAILED, 20, true)
  failedCustom = await makeStage('À reprogrammer', OrderStatus.DELIVERY_FAILED, 21)
})

afterAll(async () => {
  await prisma.carrierStageMapping.deleteMany({ where: { tenantId } })
  await prisma.tenant.delete({ where: { id: tenantId } })
  await prisma.$disconnect()
})

describe('CarrierStageMappingService.resolveStageId', () => {
  it('sans mapping : null (défaut du statut ensuite)', async () => {
    await expect(
      service.resolveStageId(tenantId, accountId, OrderStatus.SHIPPED, 'in_transit'),
    ).resolves.toBeNull()
  })

  it('priorités : défaut sociétés < compte < brut du compte', async () => {
    await service.setMapping(tenantId, {
      accountId: null,
      globalStatus: OrderStatus.SHIPPED,
      stageId: shippedTenantDefault,
    })
    await expect(
      service.resolveStageId(tenantId, accountId, OrderStatus.SHIPPED, 'in_transit'),
    ).resolves.toBe(shippedTenantDefault)

    await service.setMapping(tenantId, {
      accountId,
      globalStatus: OrderStatus.SHIPPED,
      stageId: shippedCustom,
    })
    await service.setMapping(tenantId, {
      accountId,
      globalStatus: OrderStatus.DELIVERY_FAILED,
      stageId: failedDefault,
    })
    await service.setMapping(tenantId, {
      accountId,
      globalStatus: OrderStatus.DELIVERY_FAILED,
      rawStatus: 'On Hold',
      stageId: failedCustom,
    })
    await expect(
      service.resolveStageId(tenantId, accountId, OrderStatus.SHIPPED, 'in_transit'),
    ).resolves.toBe(shippedCustom)
    // Brut précis (normalisé : « On Hold » → on_hold) prioritaire sur le statut.
    await expect(
      service.resolveStageId(tenantId, accountId, OrderStatus.DELIVERY_FAILED, 'on_hold'),
    ).resolves.toBe(failedCustom)
    await expect(
      service.resolveStageId(tenantId, accountId, OrderStatus.DELIVERY_FAILED, 'failed_delivery'),
    ).resolves.toBe(failedDefault)
  })

  it('supprimer l’étape mappée retombe sur le défaut du statut', async () => {
    await prisma.orderStage.delete({ where: { id: shippedCustom } })
    // Le mapping a disparu en cascade : retour au défaut toutes sociétés.
    const afterDelete = await service.resolveStageId(
      tenantId,
      accountId,
      OrderStatus.SHIPPED,
      'in_transit',
    )
    expect(afterDelete).toBe(shippedTenantDefault)

    // Sans aucun mapping, la transition retombe sur l’étape par défaut du statut.
    await service.setMapping(tenantId, {
      accountId: null,
      globalStatus: OrderStatus.SHIPPED,
      stageId: null,
    })
    const resolved = await service.resolveStageId(tenantId, accountId, OrderStatus.SHIPPED, 'in_transit')
    expect(resolved).toBeNull()
    const stages = await prisma.orderStage.findMany({ where: { tenantId } })
    expect(resolveStageAssignment(stages, OrderStatus.SHIPPED, resolved)).toBe(shippedDefault)
  })

  it('compte transporteur (CarrierAccount, ex. Intigo) : exception acceptée et prioritaire', async () => {
    const intigoStage = await makeStage('Expédiée Intigo', OrderStatus.SHIPPED, 13)
    await service.setMapping(tenantId, {
      accountId: carrierAccountId,
      globalStatus: OrderStatus.SHIPPED,
      stageId: intigoStage,
    })
    await expect(
      service.resolveStageId(tenantId, carrierAccountId, OrderStatus.SHIPPED, 'in_transit'),
    ).resolves.toBe(intigoStage)
    // Un compte inconnu reste refusé.
    await expect(
      service.setMapping(tenantId, {
        accountId: 'compte-inconnu',
        globalStatus: OrderStatus.SHIPPED,
        stageId: intigoStage,
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('étape désactivée ou d’un autre statut : ignorée', async () => {
    await prisma.orderStage.update({ where: { id: failedCustom }, data: { enabled: false } })
    await expect(
      service.resolveStageId(tenantId, accountId, OrderStatus.DELIVERY_FAILED, 'on_hold'),
    ).resolves.toBe(failedDefault)
    await expect(
      service.setMapping(tenantId, {
        accountId,
        globalStatus: OrderStatus.SHIPPED,
        stageId: failedDefault,
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })
})
