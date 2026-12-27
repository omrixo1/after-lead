import { BadRequestException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { CarrierAccountsService } from './carrier-accounts.service'
import { ShippingSettingsService } from './shipping-settings.service'

type Acc = {
  id: string
  tenantId: string
  carrierKey: string
  name: string
  active: boolean
  credentialsEnc: string
  isDefault: boolean
  warehouseId: string | null
  createdAt: Date
  settingsJson: unknown
}

const T = 't1'

function account(over: Partial<Acc>): Acc {
  return {
    id: 'a',
    tenantId: T,
    carrierKey: 'intigo',
    name: 'Intigo',
    active: true,
    credentialsEnc: 'enc',
    isDefault: false,
    warehouseId: null,
    createdAt: new Date('2026-01-01'),
    settingsJson: null,
    ...over,
  }
}

/** A tiny in-memory prisma: just what `ensureDefault` / `ensureInternal` / `setDefault` touch. */
function build(accounts: Acc[], defaultId: string | null) {
  const state = { accounts, defaultId }
  const prisma = {
    tenantShippingSettings: {
      findUnique: jest.fn(async () => ({ defaultCarrierAccountId: state.defaultId })),
      upsert: jest.fn(async (args: { update: { defaultCarrierAccountId: string } }) => {
        state.defaultId = args.update.defaultCarrierAccountId
      }),
    },
    carrierAccount: {
      findMany: jest.fn(async () =>
        state.accounts
          .filter((a) => a.active)
          .sort((x, y) => Number(y.isDefault) - Number(x.isDefault) || x.createdAt.getTime() - y.createdAt.getTime()),
      ),
      findFirst: jest.fn(async (args: { where: { carrierKey?: string } }) =>
        state.accounts.find((a) => (args.where.carrierKey ? a.carrierKey === args.where.carrierKey : true)) ?? null,
      ),
      updateMany: jest.fn(async (args: { where: { id: { not: string } } }) => {
        for (const a of state.accounts) if (a.id !== args.where.id.not) a.isDefault = false
      }),
      update: jest.fn(async (args: { where: { id: string }; data: Partial<Acc> }) => {
        const row = state.accounts.find((a) => a.id === args.where.id)!
        Object.assign(row, args.data)
        return row
      }),
      create: jest.fn(async (args: { data: Partial<Acc> }) => {
        const row = account({ id: `own_${state.accounts.length}`, credentialsEnc: '', ...args.data })
        state.accounts.push(row)
        return row
      }),
    },
  }
  const svc = new CarrierAccountsService(
    prisma as never,
    { encryptJson: jest.fn(), decryptJson: jest.fn() } as never,
    { get: jest.fn(), list: jest.fn(), require: jest.fn() } as never,
    { ensureTariff: jest.fn() } as never,
    { resolve: jest.fn() } as never,
  )
  return { svc, state }
}

describe('default livreur is required and heals itself', () => {
  it('keeps a valid default untouched', async () => {
    const intigo = account({ id: 'intigo', isDefault: true })
    const { svc, state } = build([intigo, account({ id: 'shipper', carrierKey: 'shipper', name: 'Shipper' })], 'intigo')
    expect((await svc.ensureDefault(T))?.id).toBe('intigo')
    expect(state.defaultId).toBe('intigo')
  })

  it('a disconnected default is replaced by the first connected livreur (flags + settings agree)', async () => {
    const gone = account({ id: 'gone', credentialsEnc: '', isDefault: true })
    const shipper = account({ id: 'shipper', carrierKey: 'shipper', name: 'Shipper' })
    const { svc, state } = build([gone, shipper], 'gone')
    expect((await svc.ensureDefault(T))?.id).toBe('shipper')
    expect(state.defaultId).toBe('shipper')
    expect(state.accounts.filter((a) => a.isDefault).map((a) => a.id)).toEqual(['shipper'])
  })

  it('no livreur at all → no default, and « Mes propres livreurs » is not created', async () => {
    const { svc, state } = build([], null)
    const def = await svc.ensureDefault(T)
    expect(def).toBeNull()
    expect(state.accounts).toHaveLength(0)
    expect(state.defaultId).toBeNull()
  })

  it('setDefault accepts the in-house livreur and keeps exactly one default', async () => {
    const intigo = account({ id: 'intigo', isDefault: true })
    const own = account({ id: 'own', carrierKey: 'internal', name: 'Mes propres livreurs', credentialsEnc: '' })
    const { svc, state } = build([intigo, own], 'intigo')
    await svc.setDefault(T, 'own')
    expect(state.defaultId).toBe('own')
    expect(state.accounts.filter((a) => a.isDefault).map((a) => a.id)).toEqual(['own'])
  })
})

describe('GET accounts never creates « Mes propres livreurs »', () => {
  it('lists an empty workspace without writing an internal account', async () => {
    const created = jest.fn()
    const prisma = {
      tenantShippingSettings: { findUnique: jest.fn(async () => null), updateMany: jest.fn() },
      carrierAccount: {
        findMany: jest.fn(async () => []),
        create: created,
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      tenant: { findUnique: jest.fn(async () => ({ slug: 'acme' })) },
    }
    const svc = new CarrierAccountsService(
      prisma as never,
      { encryptJson: jest.fn(), decryptJson: jest.fn() } as never,
      { get: jest.fn(), list: jest.fn(), require: jest.fn() } as never,
      { ensureTariff: jest.fn() } as never,
      { resolve: jest.fn() } as never,
    )
    await expect(svc.listEnsured(T)).resolves.toEqual([])
    expect(created).not.toHaveBeenCalled()
  })
})

describe('shipping settings: the default livreur cannot be removed', () => {
  it('refuses defaultCarrierAccountId = null', async () => {
    const prisma = { carrierAccount: { findFirst: jest.fn() } }
    const svc = new ShippingSettingsService(prisma as never)
    await expect(svc.patchSettings(T, { defaultCarrierAccountId: null }, MembershipRole.OWNER)).rejects.toBeInstanceOf(
      BadRequestException,
    )
  })
})
