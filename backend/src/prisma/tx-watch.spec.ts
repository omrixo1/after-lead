import { slowTxThresholdMs, transactionNameFromStack, watchTransaction } from './tx-watch'

describe('transactionNameFromStack', () => {
  it('names the first frame outside Prisma and the guard', () => {
    const stack = [
      'Error',
      '    at PrismaService.$transaction (/app/backend/src/prisma/prisma.service.ts:120:20)',
      '    at watchTransaction (/app/backend/src/prisma/tx-watch.ts:40:9)',
      '    at Proxy._transactionWithCallback (/app/node_modules/@prisma/client/runtime/library.js:1:2)',
      '    at async StockService.transfer (/app/backend/src/inventory/stock.service.ts:1897:23)',
      '    at async InventoryController.transfer (/app/backend/src/inventory/inventory.controller.ts:10:5)',
    ].join('\n')
    expect(transactionNameFromStack(stack)).toBe('StockService.transfer (inventory/stock.service.ts:1897)')
  })

  it('handles anonymous frames and missing stacks', () => {
    expect(transactionNameFromStack('Error\n    at /app/backend/dist/jobs/x.js:5:1')).toBe('<anonymous> (jobs/x.js:5)')
    expect(transactionNameFromStack(undefined)).toBe('unknown')
  })
})

describe('slowTxThresholdMs', () => {
  it('defaults to 10 s', () => {
    expect(slowTxThresholdMs(undefined)).toBe(10_000)
    expect(slowTxThresholdMs('abc')).toBe(10_000)
    expect(slowTxThresholdMs('2500')).toBe(2500)
  })
})

describe('watchTransaction', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('warns while a transaction is still open past the threshold, then when it settles', async () => {
    const warn = jest.fn()
    let clock = 0
    let resolve!: (v: string) => void
    const p = watchTransaction(() => new Promise<string>((r) => (resolve = r)), {
      name: 'Job.tick (jobs/job.ts:1)',
      thresholdMs: 10_000,
      warn,
      now: () => clock,
    })
    jest.advanceTimersByTime(10_000)
    expect(warn).toHaveBeenCalledWith('Transaction still open after 10000 ms: Job.tick (jobs/job.ts:1)')
    clock = 12_345
    resolve('ok')
    await expect(p).resolves.toBe('ok')
    expect(warn).toHaveBeenLastCalledWith('Slow transaction 12345 ms: Job.tick (jobs/job.ts:1)')
  })

  it('stays silent for fast transactions and still logs slow failures', async () => {
    const warn = jest.fn()
    let clock = 0
    await watchTransaction(async () => 1, { name: 'fast', thresholdMs: 10_000, warn, now: () => clock })
    jest.advanceTimersByTime(20_000)
    expect(warn).not.toHaveBeenCalled()

    const failing = watchTransaction(
      async () => {
        clock = 11_000
        throw new Error('boom')
      },
      { name: 'slowFail', thresholdMs: 10_000, warn, now: () => clock },
    )
    await expect(failing).rejects.toThrow('boom')
    expect(warn).toHaveBeenCalledWith('Slow transaction 11000 ms: slowFail')
  })
})
