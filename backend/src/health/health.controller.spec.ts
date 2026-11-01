import { ServiceUnavailableException } from '@nestjs/common'

import { HealthController } from './health.controller'

describe('HealthController', () => {
  const prisma = {
    $queryRaw: jest.fn(),
  }

  beforeEach(() => {
    prisma.$queryRaw.mockReset()
  })

  it('returns ok when AuthSession query succeeds', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
    const ctrl = new HealthController(prisma as never)
    const res = await ctrl.check()
    expect(res.ok).toBe(true)
    expect(res.db).toBe('ok')
    expect(prisma.$queryRaw).toHaveBeenCalled()
  })

  it('throws 503 when AuthSession query fails (schema mismatch)', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('relation "AuthSession" does not exist'))
    const ctrl = new HealthController(prisma as never)
    await expect(ctrl.check()).rejects.toBeInstanceOf(ServiceUnavailableException)
  })
})
