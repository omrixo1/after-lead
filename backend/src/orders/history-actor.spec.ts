import { classifyHistoryActor, historyReasonText } from './history-actor'

describe('history-actor', () => {
  it('names a member from actorUserId', () => {
    expect(
      classifyHistoryActor({ actorUserId: 'u1', actorName: 'Saif Ben Ammar', reason: 'fake_number' }),
    ).toEqual({ kind: 'member', name: 'Saif Ben Ammar', carrier: null, rule: null })
  })

  it('classifies Shopify cancel webhooks', () => {
    expect(
      classifyHistoryActor({
        actorUserId: null,
        reason: 'shopify_cancelled',
        reasonParams: { changeSource: 'webhook' },
      }),
    ).toMatchObject({ kind: 'shopify', rule: 'shopify_cancelled' })
  })

  it('classifies carrier webhooks as Intigo', () => {
    expect(
      classifyHistoryActor({
        actorUserId: null,
        reason: 'intigoStatus',
        reasonParams: { changeSource: 'shipping' },
      }),
    ).toMatchObject({ kind: 'carrier', carrier: 'Intigo' })
  })

  it('classifies automatic duplicate / test rules', () => {
    expect(
      classifyHistoryActor({
        actorUserId: null,
        reason: 'duplicate',
        reasonParams: { changeSource: 'system', rule: 'duplicate' },
      }),
    ).toMatchObject({ kind: 'rule', rule: 'duplicate' })
  })

  it('falls back to system', () => {
    expect(classifyHistoryActor({ actorUserId: null, reason: null })).toEqual({
      kind: 'system',
      name: null,
      carrier: null,
      rule: null,
    })
  })

  it('reads call outcome from reasonParams', () => {
    expect(historyReasonText('queue:PENDING→CANCELLED', null, { outcome: 'fake_number' })).toBe('fake_number')
  })
})
