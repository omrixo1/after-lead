import { ServiceUnavailableException } from '@nestjs/common'
import { AiProvider } from '@prisma/client'

import { AiService } from './ai.service'
import * as registry from './providers/registry'

describe('AiService', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('bascule sur le fallback si le primaire échoue', async () => {
    const primaryComplete = jest.fn().mockRejectedValue(new Error('primary down'))
    const fallbackComplete = jest.fn().mockResolvedValue({
      id: 'f1',
      model: 'gpt-4o-mini',
      stop_reason: 'end',
      content: [{ type: 'text', text: 'ok' }],
      usage: { input_tokens: 1, output_tokens: 1 },
    })

    jest.spyOn(registry, 'getProvider').mockImplementation((id: AiProvider) => {
      if (id === AiProvider.ANTHROPIC) {
        return { complete: primaryComplete } as never
      }
      return { complete: fallbackComplete } as never
    })

    const platform = {
      assertFeatureEnabled: jest.fn().mockResolvedValue(undefined),
      resolveRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        features: { assistant: true, builder: false, insights: false },
        primary: {
          provider: AiProvider.ANTHROPIC,
          apiKey: 'k1',
          model: 'claude',
          temperature: 0.2,
          maxOutputTokens: 512,
        },
        fallback: {
          provider: AiProvider.OPENAI,
          apiKey: 'k2',
          model: 'gpt-4o-mini',
          temperature: 0.2,
          maxOutputTokens: 512,
        },
      }),
    }
    const svc = new AiService(platform as never)
    const res = await svc.complete({
      tenantId: 't1',
      feature: 'assistant',
      locale: 'fr',
      featureInstructions: 'test',
      messages: [{ role: 'user', content: 'hi' }],
    })
    expect(primaryComplete).toHaveBeenCalled()
    expect(fallbackComplete).toHaveBeenCalled()
    expect(res.provider).toBe(AiProvider.OPENAI)
    expect(res.content[0]).toMatchObject({ type: 'text', text: 'ok' })
  })

  it('refuse sans fournisseur configuré', async () => {
    const platform = {
      assertFeatureEnabled: jest.fn().mockResolvedValue(undefined),
      resolveRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        features: { assistant: true, builder: false, insights: false },
        primary: null,
        fallback: null,
      }),
    }
    const svc = new AiService(platform as never)
    await expect(
      svc.complete({
        tenantId: 't1',
        feature: 'assistant',
        locale: 'fr',
        featureInstructions: 'x',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException)
  })
})
