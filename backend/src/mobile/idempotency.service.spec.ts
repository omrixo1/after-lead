import { IdempotencyService } from './idempotency.service'

describe('IdempotencyService', () => {
  it('hashBody is stable', () => {
    const svc = new IdempotencyService({} as never)
    expect(svc.hashBody({ a: 1 })).toBe(svc.hashBody({ a: 1 }))
    expect(svc.hashBody({ a: 1 })).not.toBe(svc.hashBody({ a: 2 }))
  })
})
