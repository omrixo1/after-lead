import {
  jobInflightCount,
  jobMaxConcurrency,
  resetJobConcurrencyForTests,
  resetKeyedJobSlotsForTests,
  withJobSlot,
  withKeyedJobSlot,
} from './job-concurrency'

describe('job-concurrency', () => {
  beforeEach(() => {
    resetJobConcurrencyForTests()
    resetKeyedJobSlotsForTests()
  })

  it('clamps JOB_MAX_CONCURRENCY to 1–2', () => {
    expect(jobMaxConcurrency({} as NodeJS.ProcessEnv)).toBe(1)
    expect(jobMaxConcurrency({ JOB_MAX_CONCURRENCY: '2' } as NodeJS.ProcessEnv)).toBe(2)
    expect(jobMaxConcurrency({ JOB_MAX_CONCURRENCY: '9' } as NodeJS.ProcessEnv)).toBe(2)
    expect(jobMaxConcurrency({ JOB_MAX_CONCURRENCY: '0' } as NodeJS.ProcessEnv)).toBe(1)
  })

  it('skips overlapping runs when the slot is busy', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    const first = withJobSlot('a', async () => {
      await gate
      return 'ok'
    })
    await Promise.resolve()
    expect(jobInflightCount()).toBe(1)
    const skipped = await withJobSlot('b', async () => 'nope')
    expect(skipped).toBeUndefined()
    release()
    await expect(first).resolves.toBe('ok')
    expect(jobInflightCount()).toBe(0)
  })

  it('skips a second holder of the same keyed slot', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    const first = withKeyedJobSlot('acc:1', async () => {
      await gate
      return 'ok'
    })
    await Promise.resolve()
    const skipped = await withKeyedJobSlot('acc:1', async () => 'nope')
    expect(skipped).toBeUndefined()
    const other = await withKeyedJobSlot('acc:2', async () => 'other')
    expect(other).toBe('other')
    release()
    await expect(first).resolves.toBe('ok')
  })
})
