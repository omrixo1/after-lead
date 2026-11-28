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
})
