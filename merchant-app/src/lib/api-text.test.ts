import { API_MESSAGES, MANIFEST_STATUS_LABELS, type ApiMessageCode } from '@afterlead/shared'
import { describe, expect, it } from 'vitest'

import { apiMessageText, guidanceText } from '@/lib/api-text'
import { translate, type MessageKey } from '@/lib/i18n'

const tFor = (locale: 'fr' | 'en' | 'ar') => (key: MessageKey, vars?: Record<string, string | number>) =>
  translate(locale, key, vars)

describe('API message codes', () => {
  it('every catalog code has api.* keys in FR / EN / AR', () => {
    for (const code of Object.keys(API_MESSAGES) as ApiMessageCode[]) {
      const key = `api.${code}` as MessageKey
      expect(translate('fr', key)).toBe(API_MESSAGES[code].fr)
      expect(translate('en', key)).toBe(API_MESSAGES[code].en)
      expect(translate('ar', key)).toBe(API_MESSAGES[code].ar)
    }
  })

  it('manifest status labels match shippingUi.manifestStatus.*', () => {
    for (const [status, labels] of Object.entries(MANIFEST_STATUS_LABELS)) {
      const key = `shippingUi.manifestStatus.${status}` as MessageKey
      expect(translate('en', key)).toBe(labels.en)
      expect(translate('ar', key)).toBe(labels.ar)
    }
  })

  it('translates a code with params and falls back to the server message', () => {
    const res = { message: 'Article « Mug » n’appartient pas à cette commande', messageCode: 'pack.wrongItem', messageParams: { item: 'Mug' } }
    expect(apiMessageText(res, 'en', tFor('en'))).toBe('Item “Mug” is not part of this order')
    expect(apiMessageText({ message: 'Legacy text', messageCode: 'unknown.code' }, 'en', tFor('en'))).toBe('Legacy text')
  })

  it('login « invalid credentials » follows the UI language, whatever the server sent', () => {
    const res = { message: 'E-mail ou mot de passe incorrect', messageCode: 'auth.invalidCredentials' }
    expect(apiMessageText(res, 'fr', tFor('fr'))).toBe('E-mail ou mot de passe incorrect')
    expect(apiMessageText(res, 'en', tFor('en'))).toBe('Incorrect email or password')
    expect(apiMessageText(res, 'ar', tFor('ar'))).toBe('البريد الإلكتروني أو كلمة المرور غير صحيحة')
  })

  it('builds guidance from parts with translated status params', () => {
    const g = guidanceText(
      {
        title: 'Encaissement reçu',
        detail: null,
        titleParts: [{ code: 'lookup.status', params: { orderStatus: 'PAID' } }],
        detailPart: { code: 'lookup.manifestStatus', params: { manifestStatus: 'DONE' } },
      },
      'ar',
      tFor('ar'),
    )
    expect(g.title).toBe('تم تحصيل المبلغ')
    expect(g.detail).toBe('المانيفست: منتهٍ')
  })
})
