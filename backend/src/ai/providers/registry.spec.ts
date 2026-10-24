import { AiProvider } from '@prisma/client'

import { getProvider, listProviders } from './registry'

describe('AI provider registry', () => {
  it('expose les 4 fournisseurs', () => {
    const ids = listProviders().map((p) => p.id).sort()
    expect(ids).toEqual(
      [AiProvider.ANTHROPIC, AiProvider.GOOGLE, AiProvider.MISTRAL, AiProvider.OPENAI].sort(),
    )
  })

  it('permet de changer de provider sans changer le code appelant', async () => {
    const anthropic = getProvider(AiProvider.ANTHROPIC)
    const openai = getProvider(AiProvider.OPENAI)
    expect(anthropic.id).toBe(AiProvider.ANTHROPIC)
    expect(openai.id).toBe(AiProvider.OPENAI)
    expect(typeof anthropic.complete).toBe('function')
    expect(typeof openai.complete).toBe('function')
  })

  it('testConnection mocké renvoie ok', async () => {
    const provider = getProvider(AiProvider.ANTHROPIC)
    const spy = jest.spyOn(provider, 'listModels').mockResolvedValue(['claude-sonnet-4-5'])
    const result = await provider.testConnection('sk-test')
    expect(result.ok).toBe(true)
    expect(result.models).toContain('claude-sonnet-4-5')
    spy.mockRestore()
  })
})
