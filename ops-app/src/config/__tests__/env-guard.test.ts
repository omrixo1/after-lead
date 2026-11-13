import {
  assertBuildEnv,
  checkApiUrl,
  checkRuntimeEnv,
  isProdApiHost,
  isTenantAllowed,
  parseApiUrl,
} from '../env-guard'

describe('env guard', () => {
  it('parses API URLs without the URL global', () => {
    expect(parseApiUrl('https://api.afterlead.io/v1')).toEqual({ protocol: 'https', host: 'api.afterlead.io', port: null })
    expect(parseApiUrl('http://10.0.2.2:5099')).toEqual({ protocol: 'http', host: '10.0.2.2', port: 5099 })
    expect(parseApiUrl('api.afterlead.io')).toBeNull()
    expect(parseApiUrl('')).toBeNull()
  })

  it('treats afterlead.io subdomains as production except staging', () => {
    expect(isProdApiHost('api.afterlead.io')).toBe(true)
    expect(isProdApiHost('API.AFTERLEAD.IO.')).toBe(true)
    expect(isProdApiHost('anything.afterlead.io')).toBe(true)
    expect(isProdApiHost('staging-api.afterlead.io')).toBe(false)
    expect(isProdApiHost('api.staging.afterlead.io')).toBe(false)
    expect(isProdApiHost('afterlead.io.evil.com')).toBe(false)
    expect(isProdApiHost('192.168.1.10')).toBe(false)
  })

  it('non-production builds refuse the production API', () => {
    for (const env of ['development', 'review'] as const) {
      expect(checkApiUrl(env, 'https://api.afterlead.io')).toEqual({ ok: false, problem: 'prod_api_in_non_prod' })
      expect(checkApiUrl(env, 'https://app.afterlead.io/api')).toEqual({ ok: false, problem: 'prod_api_in_non_prod' })
      expect(checkApiUrl(env, 'http://192.168.1.20:5099')).toEqual({ ok: true })
    }
  })

  it('production builds require the production API over HTTPS', () => {
    expect(checkApiUrl('production', 'https://api.afterlead.io')).toEqual({ ok: true })
    expect(checkApiUrl('production', 'http://api.afterlead.io')).toEqual({ ok: false, problem: 'insecure_api_in_prod' })
    expect(checkApiUrl('production', 'http://10.0.2.2:5099')).toEqual({ ok: false, problem: 'non_prod_api_in_prod' })
  })

  it('runtime refuses unknown envs and production config in debug builds', () => {
    expect(checkRuntimeEnv({ appEnv: 'staging', apiUrl: 'http://x', isDebugBuild: false })).toEqual({
      ok: false,
      problem: 'unknown_app_env',
    })
    expect(
      checkRuntimeEnv({ appEnv: 'production', apiUrl: 'https://api.afterlead.io', isDebugBuild: true }),
    ).toEqual({ ok: false, problem: 'prod_env_in_debug' })
    expect(
      checkRuntimeEnv({ appEnv: 'production', apiUrl: 'https://api.afterlead.io', isDebugBuild: false }),
    ).toEqual({ ok: true })
  })

  it('build-time assertion throws with host only', () => {
    expect(() => assertBuildEnv('review', 'https://api.afterlead.io')).toThrow(/prod_api_in_non_prod.*api\.afterlead\.io/)
    expect(() => assertBuildEnv('review', undefined)).toThrow(/invalid_api_url/)
    expect(() => assertBuildEnv('nope', 'http://x')).toThrow(/APP_ENV/)
    expect(assertBuildEnv('development', 'http://10.0.2.2:5099')).toBe('development')
  })

  it('non-production builds only sign in to demo tenants', () => {
    expect(isTenantAllowed('development', 'wms-demo')).toBe(true)
    expect(isTenantAllowed('review', ' Demo ')).toBe(true)
    expect(isTenantAllowed('review', 'vea')).toBe(false)
    expect(isTenantAllowed('production', 'vea')).toBe(true)
  })
})
