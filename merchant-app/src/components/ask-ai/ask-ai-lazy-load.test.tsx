// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listAiConversations: vi.fn(),
  getAiQuota: vi.fn(),
  getAiStatus: vi.fn(),
}))

vi.mock('@/lib/ask-ai-api', () => ({
  ...api,
  createAiConversation: vi.fn(),
  getAiConversation: vi.fn(),
  renameAiConversation: vi.fn(),
  deleteAiConversation: vi.fn(),
  searchAiMentions: vi.fn(),
  sendAiFeedback: vi.fn(),
  streamAiChat: vi.fn(),
}))
vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 'tok', user: { id: 'u1', tenantId: 't1' } }) }))
vi.mock('@/lib/use-query-scope', () => ({ useQueryScope: () => ({ userId: 'u1', tenantId: 't1' }) }))
vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: 'fr' }),
  getAppLocale: () => 'fr',
  translate: (_l: string, k: string) => k,
}))

import { AskAiHostProvider, useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiSessionProvider, useAskAiSession } from '@/components/ask-ai/ask-ai-session-context'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  api.listAiConversations.mockResolvedValue([])
  api.getAiQuota.mockResolvedValue({ exceeded: false, dailyPercent: 0 })
  api.getAiStatus.mockResolvedValue({ enabled: true, features: { assistant: true, builder: false, insights: false } })
  sessionStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

let hostApi: ReturnType<typeof useAskAiHost>
let sessionApi: ReturnType<typeof useAskAiSession>
function Grab() {
  hostApi = useAskAiHost()
  sessionApi = useAskAiSession()
  useEffect(() => undefined)
  return null
}

async function mount(path = '/app/orders') {
  const client = new QueryClient()
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <AskAiHostProvider>
            <AskAiSessionProvider>
              <Grab />
            </AskAiSessionProvider>
          </AskAiHostProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  })
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10))
  })
}

describe('assistant data is loaded only when the panel is used', () => {
  it('a normal page with the panel closed makes no AI request at all', async () => {
    await mount()
    expect(api.getAiStatus).not.toHaveBeenCalled()
    expect(api.listAiConversations).not.toHaveBeenCalled()
    expect(api.getAiQuota).not.toHaveBeenCalled()
  })

  it('opening the panel requests the status once (the button works before the status is known)', async () => {
    await mount()
    await act(async () => {
      hostApi.togglePanel()
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(api.getAiStatus).toHaveBeenCalledTimes(1)
    expect(hostApi.open).toBe(true)
  })

  it('the full-screen route needs the status', async () => {
    await mount('/app/ai')
    expect(api.getAiStatus).toHaveBeenCalledTimes(1)
  })

  it('concurrent history / quota reloads share one request each', async () => {
    await mount()
    await act(async () => {
      await Promise.all([
        sessionApi.reloadHistory(),
        sessionApi.reloadHistory(),
        sessionApi.reloadQuota(),
        sessionApi.reloadQuota(),
      ])
    })
    expect(api.listAiConversations).toHaveBeenCalledTimes(1)
    expect(api.getAiQuota).toHaveBeenCalledTimes(1)
  })
})
