import {
  isFcmConfigured,
  parseFcmServiceAccount,
  resetFcmStateForTests,
} from './fcm-http-v1'

describe('fcm-http-v1', () => {
  const prevProject = process.env.FCM_PROJECT_ID
  const prevJson = process.env.FCM_SERVICE_ACCOUNT_JSON

  afterEach(() => {
    resetFcmStateForTests()
    if (prevProject === undefined) delete process.env.FCM_PROJECT_ID
    else process.env.FCM_PROJECT_ID = prevProject
    if (prevJson === undefined) delete process.env.FCM_SERVICE_ACCOUNT_JSON
    else process.env.FCM_SERVICE_ACCOUNT_JSON = prevJson
  })

  it('isFcmConfigured requires both env vars', () => {
    delete process.env.FCM_PROJECT_ID
    delete process.env.FCM_SERVICE_ACCOUNT_JSON
    expect(isFcmConfigured()).toBe(false)
    process.env.FCM_PROJECT_ID = 'demo'
    expect(isFcmConfigured()).toBe(false)
    process.env.FCM_SERVICE_ACCOUNT_JSON = Buffer.from('{}').toString('base64')
    expect(isFcmConfigured()).toBe(true)
  })

  it('parseFcmServiceAccount decodes base64 JSON', () => {
    const sa = {
      client_email: 'bot@demo.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n',
      project_id: 'demo',
    }
    process.env.FCM_SERVICE_ACCOUNT_JSON = Buffer.from(JSON.stringify(sa)).toString(
      'base64',
    )
    const parsed = parseFcmServiceAccount()
    expect(parsed?.client_email).toBe(sa.client_email)
    expect(parsed?.private_key).toContain('BEGIN PRIVATE KEY')
    expect(parsed?.private_key).toContain('\n')
  })

  it('parseFcmServiceAccount returns null on garbage', () => {
    expect(parseFcmServiceAccount('not-base64-json!!!')).toBeNull()
  })
})
