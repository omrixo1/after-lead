import { backgroundJobsEnabled, isBackgroundJobsDisabled } from './background-jobs'

describe('background-jobs flag', () => {
  const prev = process.env.DISABLE_BACKGROUND_JOBS

  afterEach(() => {
    if (prev === undefined) delete process.env.DISABLE_BACKGROUND_JOBS
    else process.env.DISABLE_BACKGROUND_JOBS = prev
  })

  it('disabled for true/1/yes/on', () => {
    for (const v of ['true', '1', 'yes', 'on', 'TRUE']) {
      process.env.DISABLE_BACKGROUND_JOBS = v
      expect(isBackgroundJobsDisabled()).toBe(true)
      expect(backgroundJobsEnabled()).toBe(false)
    }
  })

  it('enabled when unset or false', () => {
    delete process.env.DISABLE_BACKGROUND_JOBS
    expect(isBackgroundJobsDisabled()).toBe(false)
    process.env.DISABLE_BACKGROUND_JOBS = 'false'
    expect(isBackgroundJobsDisabled()).toBe(false)
  })
})
