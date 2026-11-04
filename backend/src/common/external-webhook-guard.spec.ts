import {
  PROD_PUBLIC_API_URL,
  getExternalWebhookMutationBlockReason,
} from './external-webhook-guard'

describe('external-webhook-guard', () => {
  const prev = {
    NODE_ENV: process.env.NODE_ENV,
    PUBLIC_API_URL: process.env.PUBLIC_API_URL,
    ALLOW_REMOTE_DB: process.env.ALLOW_REMOTE_DB,
    DISABLE_BACKGROUND_JOBS: process.env.DISABLE_BACKGROUND_JOBS,
    JEST_WORKER_ID: process.env.JEST_WORKER_ID,
  }

  afterEach(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })

  function clearGuards() {
    delete process.env.ALLOW_REMOTE_DB
    delete process.env.DISABLE_BACKGROUND_JOBS
    delete process.env.JEST_WORKER_ID
  }

  it('allows Jest runtime even when flags look unsafe', () => {
    clearGuards()
    process.env.JEST_WORKER_ID = '1'
    process.env.ALLOW_REMOTE_DB = '1'
    process.env.NODE_ENV = 'development'
    expect(getExternalWebhookMutationBlockReason(PROD_PUBLIC_API_URL)).toBeNull()
  })

  it('blocks ALLOW_REMOTE_DB', () => {
    clearGuards()
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_API_URL = PROD_PUBLIC_API_URL
    process.env.ALLOW_REMOTE_DB = '1'
    expect(getExternalWebhookMutationBlockReason(PROD_PUBLIC_API_URL)).toMatch(/ALLOW_REMOTE_DB/)
  })

  it('blocks DISABLE_BACKGROUND_JOBS', () => {
    clearGuards()
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_API_URL = PROD_PUBLIC_API_URL
    process.env.DISABLE_BACKGROUND_JOBS = 'true'
    expect(getExternalWebhookMutationBlockReason(PROD_PUBLIC_API_URL)).toMatch(
      /DISABLE_BACKGROUND_JOBS/,
    )
  })

  it('blocks non-production NODE_ENV', () => {
    clearGuards()
    process.env.NODE_ENV = 'development'
    process.env.PUBLIC_API_URL = PROD_PUBLIC_API_URL
    expect(getExternalWebhookMutationBlockReason(PROD_PUBLIC_API_URL)).toMatch(/NODE_ENV/)
  })

  it('blocks non-prod PUBLIC_API_URL', () => {
    clearGuards()
    process.env.NODE_ENV = 'production'
    expect(getExternalWebhookMutationBlockReason('https://api-dev.afterlead.io')).toMatch(
      /PUBLIC_API_URL/,
    )
  })

  it('allows production + prod PUBLIC_API_URL', () => {
    clearGuards()
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_API_URL = PROD_PUBLIC_API_URL
    expect(getExternalWebhookMutationBlockReason(PROD_PUBLIC_API_URL)).toBeNull()
  })
})
