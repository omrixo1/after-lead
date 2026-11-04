import { AiProvider } from '@prisma/client'

import {
  AiPlatformConfigService,
  maskApiKey,
} from './ai-platform-config.service'

describe('maskApiKey', () => {
  it('masque en ne gardant que 4 caractères', () => {
    expect(maskApiKey('sk-ant-abcdefghijklmnopqrstuvwxyz')).toBe('…wxyz')
  })

  it('gère les clés courtes', () => {
    expect(maskApiKey('ab')).toBe('…****')
  })

  it('null → null', () => {
    expect(maskApiKey(null)).toBeNull()
  })
})

describe('AiPlatformConfigService', () => {
  function make(opts?: {
    row?: Record<string, unknown>
    envKey?: string
  }) {
    const row = {
      id: 'default',
      enabled: false,
      featureAssistant: true,
      featureBuilder: false,
      featureInsights: false,
      primaryProvider: AiProvider.ANTHROPIC,
      primaryApiKeyEnc: null as string | null,
      primaryModel: null as string | null,
      temperature: 0.3,
      maxOutputTokens: 2048,
      fallbackProvider: null,
      fallbackApiKeyEnc: null,
      fallbackModel: null,
      lastTestAt: null,
      lastTestOk: null,
      lastTestMessage: null,
      lastTestModels: null,
      updatedAt: new Date(),
      updatedByUserId: null,
      ...opts?.row,
    }
    const prisma = {
      aiPlatformSettings: {
        upsert: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockImplementation(async ({ data }) => {
          Object.assign(row, data)
          return row
        }),
      },
      aiTenantOverride: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $queryRaw: jest.fn().mockImplementation(async () => [
        {
          enabled: row.enabled,
          featureAssistant: row.featureAssistant,
          featureBuilder: row.featureBuilder,
          featureInsights: row.featureInsights,
          tenantOverride: null,
        },
      ]),
    }
    const crypto = {
      encryptUtf8: (s: string) => `enc:gcm1:iv:tag:${Buffer.from(s).toString('base64')}`,
      decryptUtf8: (s: string) => {
        const b64 = s.split(':').pop()!
        return Buffer.from(b64, 'base64').toString('utf8')
      },
    }
    const config = {
      get: (k: string) => (k === 'ANTHROPIC_API_KEY' ? opts?.envKey : undefined),
    }
    const cache = new Map<string, unknown>()
    const metaCache = {
      get: (k: string) => cache.get(k) ?? null,
      set: (k: string, v: unknown) => cache.set(k, v),
      getOrSet: async (k: string, fn: () => Promise<unknown>) => {
        if (cache.has(k)) return cache.get(k)
        const v = await fn()
        cache.set(k, v)
        return v
      },
      invalidatePrefix: (p: string) => {
        for (const k of [...cache.keys()]) if (k.startsWith(p)) cache.delete(k)
      },
    }
    const svc = new AiPlatformConfigService(
      prisma as never,
      crypto as never,
      config as never,
      metaCache as never,
    )
    return { svc, prisma, row }
  }

  it('chiffre la clé à l’update et la masque en lecture', async () => {
    const { svc, row } = make()
    await svc.updateSettings('admin1', {
      primaryApiKey: 'sk-ant-secretkey-a3f9',
      enabled: true,
    })
    expect(row.primaryApiKeyEnc).toMatch(/^enc:gcm1:/)
    const view = await svc.getAdminView()
    expect(view.primary.apiKeyMasked).toBe('…a3f9')
    expect(JSON.stringify(view)).not.toContain('sk-ant-secretkey')
  })

  it('bootstrap env si pas de clé DB', async () => {
    const { svc } = make({ envKey: 'sk-env-bootstrap-zz99' })
    const runtime = await svc.resolveRuntimeConfig({ requireEnabled: false })
    expect(runtime.primary?.apiKey).toBe('sk-env-bootstrap-zz99')
    expect(runtime.primary?.provider).toBe(AiProvider.ANTHROPIC)
  })

  it('getPublicStatus respecte le switch global', async () => {
    const { svc } = make({ row: { enabled: false } })
    const status = await svc.getPublicStatus('t1')
    expect(status.enabled).toBe(false)
    expect(status.features.assistant).toBe(false)
    expect(status.comingSoonMessage).toMatch(/bientôt disponible/i)
  })
})
