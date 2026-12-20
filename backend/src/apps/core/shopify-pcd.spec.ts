import {
  isShopifyProtectedCustomerDataError,
  rewriteShopifyProtectedCustomerDataError,
  SHOPIFY_PCD_ACCESS_FIX_FR,
  shopifyUserFacingError,
} from '@afterlead/shared'

describe('Shopify protected customer data errors', () => {
  const subscribe =
    'This app is not approved to subscribe to webhook topics containing protected customer data'
  const access = 'This app is not approved to access protected customer data'

  it('détecte le refus d’abonnement webhook PCD', () => {
    expect(isShopifyProtectedCustomerDataError(subscribe)).toBe(true)
    expect(isShopifyProtectedCustomerDataError(`orders/create: ${subscribe}`)).toBe(true)
    expect(isShopifyProtectedCustomerDataError(access)).toBe(true)
    expect(
      isShopifyProtectedCustomerDataError(
        'Shopify 403 · webhookSubscriptions · protected customer data · ' + access,
      ),
    ).toBe(true)
    expect(isShopifyProtectedCustomerDataError(SHOPIFY_PCD_ACCESS_FIX_FR)).toBe(true)
    expect(isShopifyProtectedCustomerDataError('Shopify 403 · missing scope')).toBe(false)
  })

  it('réécrit le texte Shopify brut vers le correctif', () => {
    expect(rewriteShopifyProtectedCustomerDataError(subscribe)).toBe(SHOPIFY_PCD_ACCESS_FIX_FR)
    expect(rewriteShopifyProtectedCustomerDataError('missing scope')).toBe('missing scope')
    expect(shopifyUserFacingError(subscribe, 'FIX')).toBe('FIX')
    expect(shopifyUserFacingError('other', 'FIX')).toBe('other')
  })
})
