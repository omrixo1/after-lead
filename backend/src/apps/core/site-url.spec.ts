import { BadRequestException } from '@nestjs/common'

import { assertSafePublicHttpsUrl } from './site-url'

describe('assertSafePublicHttpsUrl', () => {
  it('accepte une URL https publique', () => {
    expect(assertSafePublicHttpsUrl('https://boutique.example.com/', { nodeEnv: 'production' })).toBe(
      'https://boutique.example.com',
    )
  })

  it('rejette http', () => {
    expect(() => assertSafePublicHttpsUrl('http://boutique.example.com', { nodeEnv: 'production' })).toThrow(
      BadRequestException,
    )
  })

  it('rejette localhost en production', () => {
    expect(() => assertSafePublicHttpsUrl('https://localhost/shop', { nodeEnv: 'production' })).toThrow(
      BadRequestException,
    )
  })

  it('rejette une IP privée en production', () => {
    expect(() => assertSafePublicHttpsUrl('https://192.168.1.10', { nodeEnv: 'production' })).toThrow(
      BadRequestException,
    )
    expect(() => assertSafePublicHttpsUrl('https://10.0.0.5', { nodeEnv: 'production' })).toThrow(BadRequestException)
  })

  it('autorise localhost en development', () => {
    expect(assertSafePublicHttpsUrl('https://localhost:8443', { nodeEnv: 'development' })).toBe(
      'https://localhost:8443',
    )
  })
})
