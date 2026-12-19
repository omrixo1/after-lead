import {
  backgroundJobsEnabled,
  describeJobsScope,
  getJobsScope,
  isBackgroundJobsDisabled,
  jobsAllowlistWarning,
  parseJobsTenantAllowlist,
} from './background-jobs'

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

describe('parseJobsTenantAllowlist', () => {
  it('splits on commas/spaces/semicolons, lowercases, dedupes, drops invalid slugs', () => {
    expect(parseJobsTenantAllowlist('vea, WMS-Demo-Test ;vea  demo_2')).toEqual([
      'vea',
      'wms-demo-test',
      'demo_2',
    ])
    expect(parseJobsTenantAllowlist('  , ;; -bad, ok!, ')).toEqual([])
    expect(parseJobsTenantAllowlist(undefined)).toEqual([])
    expect(parseJobsTenantAllowlist('')).toEqual([])
  })
})

describe('getJobsScope', () => {
  const env = (e: Record<string, string>) => e as NodeJS.ProcessEnv

  it('local default: DISABLE_BACKGROUND_JOBS=true and no allowlist → off', () => {
    expect(getJobsScope(env({ NODE_ENV: 'development', DISABLE_BACKGROUND_JOBS: 'true' }))).toEqual({
      mode: 'off',
    })
  })

  it('DISABLE_BACKGROUND_JOBS=true keeps jobs off even when an allowlist is set', () => {
    expect(
      getJobsScope(
        env({
          NODE_ENV: 'development',
          DISABLE_BACKGROUND_JOBS: 'true',
          ALLOW_REMOTE_DB: '1',
          JOBS_TENANT_ALLOWLIST: 'vea,wms-demo-test',
        }),
      ),
    ).toEqual({ mode: 'off' })
  })

  it('allowlist set + jobs enabled → jobs run only for those slugs', () => {
    expect(
      getJobsScope(
        env({
          NODE_ENV: 'development',
          DISABLE_BACKGROUND_JOBS: 'false',
          ALLOW_REMOTE_DB: '1',
          JOBS_TENANT_ALLOWLIST: 'vea,wms-demo-test',
        }),
      ),
    ).toEqual({ mode: 'allowlist', slugs: ['vea', 'wms-demo-test'] })
  })

  it('dev machine on the remote DB never runs "all tenants", even with DISABLE_BACKGROUND_JOBS=false', () => {
    expect(
      getJobsScope(
        env({ NODE_ENV: 'development', DISABLE_BACKGROUND_JOBS: 'false', ALLOW_REMOTE_DB: '1' }),
      ),
    ).toEqual({ mode: 'off' })
  })

  it('an allowlist with no valid slug fails closed (off)', () => {
    expect(
      getJobsScope(
        env({
          NODE_ENV: 'development',
          DISABLE_BACKGROUND_JOBS: 'true',
          JOBS_TENANT_ALLOWLIST: ' , -x ',
        }),
      ),
    ).toEqual({ mode: 'off' })
  })

  it('production ignores the allowlist (never silences jobs for every merchant)', () => {
    expect(
      getJobsScope(
        env({
          NODE_ENV: 'production',
          DISABLE_BACKGROUND_JOBS: 'false',
          JOBS_TENANT_ALLOWLIST: 'vea',
        }),
      ),
    ).toEqual({ mode: 'all' })
    expect(jobsAllowlistWarning(env({ NODE_ENV: 'production', JOBS_TENANT_ALLOWLIST: 'vea' }))).toMatch(
      /ignored in production/,
    )
  })

  it('local database (tests, Postgres.app) with jobs enabled → all', () => {
    expect(getJobsScope(env({ NODE_ENV: 'test', DISABLE_BACKGROUND_JOBS: 'false' }))).toEqual({
      mode: 'all',
    })
  })

  it('NODE_ENV=test ignores a leaked ALLOW_REMOTE_DB (jest always uses the local *_test DB)', () => {
    expect(
      getJobsScope(
        env({ NODE_ENV: 'test', DISABLE_BACKGROUND_JOBS: 'false', ALLOW_REMOTE_DB: '1' }),
      ),
    ).toEqual({ mode: 'all' })
  })

  it('describeJobsScope shape used by /health', () => {
    expect(
      describeJobsScope(
        env({ NODE_ENV: 'development', DISABLE_BACKGROUND_JOBS: 'true', JOBS_TENANT_ALLOWLIST: 'vea' }),
      ),
    ).toEqual({ jobsScope: 'off', jobsAllowlist: [] })
    expect(
      describeJobsScope(
        env({ NODE_ENV: 'development', DISABLE_BACKGROUND_JOBS: 'false', JOBS_TENANT_ALLOWLIST: 'vea' }),
      ),
    ).toEqual({ jobsScope: 'allowlist', jobsAllowlist: ['vea'] })
    expect(
      describeJobsScope(env({ NODE_ENV: 'development', DISABLE_BACKGROUND_JOBS: 'true' })),
    ).toEqual({ jobsScope: 'off', jobsAllowlist: [] })
    expect(describeJobsScope(env({ NODE_ENV: 'production' }))).toEqual({
      jobsScope: 'all',
      jobsAllowlist: [],
    })
  })

  it('warns when the allowlist has no valid slug', () => {
    expect(
      jobsAllowlistWarning(env({ NODE_ENV: 'development', JOBS_TENANT_ALLOWLIST: ' , -x' })),
    ).toMatch(/no valid slug/)
    expect(jobsAllowlistWarning(env({ NODE_ENV: 'development' }))).toBeNull()
    expect(
      jobsAllowlistWarning(env({ NODE_ENV: 'development', JOBS_TENANT_ALLOWLIST: 'vea' })),
    ).toBeNull()
    expect(
      jobsAllowlistWarning(
        env({ NODE_ENV: 'development', DISABLE_BACKGROUND_JOBS: 'true', JOBS_TENANT_ALLOWLIST: 'vea' }),
      ),
    ).toMatch(/DISABLE_BACKGROUND_JOBS is set/)
  })
})
