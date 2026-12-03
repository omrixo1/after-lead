import {
  jobInflightCount,
  jobMaxConcurrency,
  resetJobConcurrencyForTests,
  withJobSlot,
} from './job-concurrency'

describe('job-concurrency', () => {
  beforeEach(() => resetJobConcurrencyForTests())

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
})
