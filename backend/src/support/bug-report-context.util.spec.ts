import {
  BUG_REPORT_LIMITS,
  redactPiiInText,
  sanitizeApiCalls,
  sanitizeBugContext,
  sanitizeConsoleEntries,
  scrubObjectDeep,
} from './bug-report-context.util'

describe('bug-report-context.util', () => {
  it('excludes tokens, bodies and PII keys from context', () => {
    const sanitized = sanitizeBugContext({
      url: 'https://app.afterlead.io/app/orders',
      pageTitle: 'Commandes',
      userId: 'u1',
      tenantId: 't1',
      authorization: 'Bearer secret',
      token: 'abc',
      body: { customerName: 'Ali', phone: '+216123' },
      apiCalls: [
        {
          method: 'POST',
          path: '/orders?token=xyz',
          status: 500,
          durationMs: 12.4,
          requestId: 'req-1',
          at: '2026-01-01T00:00:00.000Z',
          body: { password: 'nope' },
        },
      ],
      consoleEntries: [
        {
          level: 'error',
          message: 'Failed for ali@example.com phone +216 12 345 678 Bearer tok123',
          at: '2026-01-01T00:00:00.000Z',
        },
      ],
    })

    expect(sanitized).not.toHaveProperty('authorization')
    expect(sanitized).not.toHaveProperty('token')
    expect(sanitized).not.toHaveProperty('body')
    expect(sanitized.url).toBe('https://app.afterlead.io/app/orders')

    const calls = sanitized.apiCalls as ReturnType<typeof sanitizeApiCalls>
    expect(calls).toHaveLength(1)
    expect(calls[0].path).toBe('/orders')
    expect(calls[0]).not.toHaveProperty('body')
    expect(calls[0].requestId).toBe('req-1')
    expect(calls[0].durationMs).toBe(12)

    const consoles = sanitized.consoleEntries as ReturnType<typeof sanitizeConsoleEntries>
    expect(consoles[0].message).toContain('[email]')
    expect(consoles[0].message).toContain('[phone]')
    expect(consoles[0].message).toContain('[redacted]')
  })

  it('caps api/console rings at 20', () => {
    const apiCalls = Array.from({ length: 30 }, (_, i) => ({
      method: 'GET',
      path: `/x/${i}`,
      status: 200,
      durationMs: 1,
      requestId: `r${i}`,
      at: new Date().toISOString(),
    }))
    expect(sanitizeApiCalls(apiCalls)).toHaveLength(20)
    expect(sanitizeConsoleEntries(apiCalls.map((c) => ({ level: 'warn', message: c.path, at: c.at })))).toHaveLength(
      20,
    )
  })

  it('scrubObjectDeep drops blocked keys', () => {
    const scrubbed = scrubObjectDeep({
      ok: 'yes',
      password: 'secret',
      nested: { access_token: 't', phone: '1', keep: 2 },
    }) as Record<string, unknown>
    expect(scrubbed.ok).toBe('yes')
    expect(scrubbed).not.toHaveProperty('password')
    expect((scrubbed.nested as Record<string, unknown>).keep).toBe(2)
    expect(scrubbed.nested as Record<string, unknown>).not.toHaveProperty('access_token')
    expect(scrubbed.nested as Record<string, unknown>).not.toHaveProperty('phone')
  })

  it('redacts emails and phones in free text', () => {
    expect(redactPiiInText('mail a@b.co tel +33 1 23 45 67 89')).toBe(
      'mail [email] tel [phone]',
    )
  })

  it('exposes upload limits used by the service', () => {
    expect(BUG_REPORT_LIMITS.maxExtraAttachments).toBe(5)
    expect(BUG_REPORT_LIMITS.maxReportsPerHour).toBe(10)
    expect(BUG_REPORT_LIMITS.maxFileBytes).toBe(8 * 1024 * 1024)
  })
})
