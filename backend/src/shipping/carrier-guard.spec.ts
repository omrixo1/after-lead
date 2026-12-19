import { BadRequestException } from '@nestjs/common'

import { assertCarrierCallAllowed, isMockCarrierTenant, mockCarrierSlugs, MOCK_CARRIER_KEY } from './carrier-guard'

const prismaFor = (slug: string) => ({ tenant: { findUnique: async () => ({ slug }) } }) as never

describe('carrier-guard', () => {
  const saved = process.env.MOCK_CARRIER_TENANTS
  afterEach(() => {
    if (saved === undefined) delete process.env.MOCK_CARRIER_TENANTS
    else process.env.MOCK_CARRIER_TENANTS = saved
  })

  it('the test carrier is for vea and wms-demo-test by default', () => {
    delete process.env.MOCK_CARRIER_TENANTS
    expect(mockCarrierSlugs()).toEqual(['vea', 'wms-demo-test'])
  })

  it('MOCK_CARRIER_TENANTS overrides the list (case and separators ignored)', () => {
    process.env.MOCK_CARRIER_TENANTS = ' Foo ; bar,baz '
    expect(mockCarrierSlugs()).toEqual(['foo', 'bar', 'baz'])
  })

  it('allows the test carrier on our test workspaces only', async () => {
    delete process.env.MOCK_CARRIER_TENANTS
    expect(await isMockCarrierTenant(prismaFor('vea'), 't1')).toBe(true)
    expect(await isMockCarrierTenant(prismaFor('real-client'), 't1')).toBe(false)
    await expect(assertCarrierCallAllowed(prismaFor('vea'), 't1', MOCK_CARRIER_KEY)).resolves.toBeUndefined()
    await expect(assertCarrierCallAllowed(prismaFor('real-client'), 't1', MOCK_CARRIER_KEY)).rejects.toBeInstanceOf(
      BadRequestException,
    )
  })

  it('allows a real carrier on an allowlisted workspace even when background jobs are disabled', async () => {
    const savedDisable = process.env.DISABLE_BACKGROUND_JOBS
    const savedAllow = process.env.JOBS_TENANT_ALLOWLIST
    const savedNode = process.env.NODE_ENV
    const savedJest = process.env.JEST_WORKER_ID
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
    process.env.NODE_ENV = 'development'
    delete process.env.JEST_WORKER_ID
    try {
      await expect(assertCarrierCallAllowed(prismaFor('vea'), 't-carrier-vea', 'intigo')).resolves.toBeUndefined()
      await expect(
        assertCarrierCallAllowed(prismaFor('real-client'), 't-carrier-real', 'intigo'),
      ).rejects.toBeInstanceOf(BadRequestException)
    } finally {
      if (savedDisable === undefined) delete process.env.DISABLE_BACKGROUND_JOBS
      else process.env.DISABLE_BACKGROUND_JOBS = savedDisable
      if (savedAllow === undefined) delete process.env.JOBS_TENANT_ALLOWLIST
      else process.env.JOBS_TENANT_ALLOWLIST = savedAllow
      if (savedNode === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = savedNode
      if (savedJest === undefined) delete process.env.JEST_WORKER_ID
      else process.env.JEST_WORKER_ID = savedJest
    }
  })
})
