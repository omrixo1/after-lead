import { API_MESSAGES } from '@afterlead/shared'

import { TenantCompanyService } from './tenant-company.service'

describe('warehouse sender address', () => {
  const svc = new TenantCompanyService({} as never, {} as never)

  it('is ready with gouvernorat + délégation; street is optional', () => {
    expect(svc.warehouseAddressReady(null)).toBe(false)
    expect(svc.warehouseAddressReady({ governorate: 'Tunis', city: '', address: '12 rue' })).toBe(false)
    expect(svc.warehouseAddressReady({ governorate: 'Tunis', city: 'Bab Bhar', address: '  ' })).toBe(true)
    expect(svc.warehouseAddressReady({ governorate: 'Tunis', city: 'Bab Bhar', address: '12 rue de Marseille' })).toBe(
      true,
    )
  })

  it('prepare blocker copy is « Adresse d’expédition manquante »', () => {
    expect(API_MESSAGES['shipping.blockerSenderAddress'].fr).toBe('Adresse d’expédition manquante')
  })
})
