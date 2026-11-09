import { useMotionEnabled } from '@afterlead/ui'
import { Sparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { DemoVizPreview } from '@/components/ask-ai/ask-ai-demo-charts'
import { AskAiMarkdown } from '@/components/ask-ai/ask-ai-markdown'
import { useAskAiSession } from '@/components/ask-ai/ask-ai-session-context'
import { VIZ_TILE_PRESETS } from '@/components/ask-ai/ask-ai-suggestions'
import { streamAiChat, type AiEntity } from '@/lib/ask-ai-api'
import { getAppLocale, useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type TileState = {
  prompt: string
  loading: boolean
  content: string | null
  error: string | null
  editing: boolean
}

const DEMO_KIND: Array<'line' | 'bars' | 'kpi'> = ['bars', 'kpi', 'line']

const emptyTile = (prompt = ''): TileState => ({
  prompt,
  loading: false,
  content: null,
  error: null,
  editing: false,
})

/**
 * Tiles « Décrivez, on visualise » — preview animée, puis génération via tools read-only.
 */
export function AskAiVizTiles({
  onOpenInConversation,
}: {
  onOpenInConversation: (prompt: string, content: string) => void
}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const session = useAskAiSession()
  const motionEnabled = useMotionEnabled()
  const [cycle, setCycle] = useState(0)
  const [tiles, setTiles] = useState<TileState[]>(() =>
    VIZ_TILE_PRESETS.map((p) => emptyTile(t(p.placeholderKey))),
  )

  const role = user?.membershipRole ?? null
  const canFinance = role === 'OWNER' || role === 'TENANT_ADMIN'

  // Relance les démos animées toutes les 4 s (caption stable = preset de la tuile).
  useEffect(() => {
    const id = window.setInterval(() => setCycle((c) => c + 1), 4000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    setTiles((prev) =>
      prev.map((tile, i) => {
        if (tile.content || tile.loading || tile.editing) return tile
        return { ...tile, prompt: t(VIZ_TILE_PRESETS[i].placeholderKey) }
      }),
    )
  }, [t])

  const runTile = async (index: number) => {
    if (!token) return
    const prompt = tiles[index].prompt.trim()
    if (!prompt || tiles[index].loading) return

    if (!canFinance && /finance|encaissement|dépense|salary|salaire/i.test(prompt)) {
      setTiles((prev) =>
        prev.map((tile, i) =>
          i === index
            ? { ...tile, error: t('assistant.viz.permissionDenied'), content: null }
            : tile,
        ),
      )
      return
    }

    setTiles((prev) =>
      prev.map((tile, i) =>
        i === index
          ? { ...tile, loading: true, error: null, content: null, editing: false }
          : tile,
      ),
    )

    let content = ''
    await streamAiChat({
      token,
      message: `Génère une visualisation concise (tableau markdown et/ou KPIs) pour : ${prompt}. Pas de prose longue.`,
      conversationId: null,
      locale: getAppLocale(),
      pagePath: '/app/ai',
      mentions: [] as AiEntity[],
      onEvent: (ev) => {
        if (ev.type === 'delta') content += ev.text
        if (ev.type === 'done') content = ev.content
        if (ev.type === 'error') {
          setTiles((prev) =>
            prev.map((tile, i) =>
              i === index
                ? {
                    ...tile,
                    loading: false,
                    error:
                      ev.code === 'AI_QUOTA_EXCEEDED'
                        ? t('assistant.quotaExceeded')
                        : ev.message || t('assistant.error'),
                  }
                : tile,
            ),
          )
        }
      },
    })

    setTiles((prev) =>
      prev.map((tile, i) =>
        i === index
          ? {
              ...tile,
              loading: false,
              content: content.trim() || null,
              error: content.trim() ? null : tile.error,
            }
          : tile,
      ),
    )
    void session.reloadHistory()
  }

  const tryFirstEmpty = () => {
    const idx = tiles.findIndex((x) => !x.content && !x.loading)
    const target = idx >= 0 ? idx : 0
    setTiles((prev) =>
      prev.map((tile, i) =>
        i === target
          ? {
              ...tile,
              editing: true,
              prompt: tile.prompt || t(VIZ_TILE_PRESETS[i].placeholderKey),
            }
          : tile,
      ),
    )
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold">{t('assistant.viz.sectionTitle')}</h2>
          <p className="mt-0.5 text-[12px] text-[var(--ask-ai-muted)]">
            {t('assistant.viz.sectionDesc')}
          </p>
        </div>
        <button
          type="button"
          onClick={tryFirstEmpty}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-3 text-[12px] font-medium hover:bg-[var(--ask-ai-card-hover)]"
        >
          <Sparkles className="size-3.5 text-[var(--brand-orange)]" />
          {t('assistant.viz.try')}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {tiles.map((tile, index) => {
          const kind = DEMO_KIND[index]
          const showDemo = !tile.content && !tile.loading && !tile.editing
          return (
            <div
              key={VIZ_TILE_PRESETS[index].id}
              className="group relative flex min-h-[168px] flex-col overflow-hidden rounded-2xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)]"
              onMouseEnter={() => {
                if (!tile.content && !tile.loading) {
                  setTiles((prev) =>
                    prev.map((x, i) => (i === index ? { ...x, editing: true } : x)),
                  )
                }
              }}
              onMouseLeave={() => {
                if (!tile.content && !tile.loading && !tile.prompt.trim()) {
                  setTiles((prev) =>
                    prev.map((x, i) => (i === index ? { ...x, editing: false } : x)),
                  )
                }
              }}
            >
              <AnimatePresence mode="wait">
                {tile.loading ? (
                  <motion.div
                    key="load"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="ask-ai-shimmer absolute inset-0"
                  />
                ) : null}
              </AnimatePresence>

              {showDemo ? (
                <DemoVizPreview
                  key={`demo-${index}-${cycle}`}
                  kind={kind}
                  caption={tile.prompt}
                />
              ) : tile.content ? (
                <div className="flex min-h-0 flex-1 flex-col p-3">
                  <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-composer)] p-2">
                    <AskAiMarkdown content={tile.content} />
                  </div>
                  <button
                    type="button"
                    className="mt-2 h-8 rounded-lg border border-[var(--ask-ai-border)] text-[12px] font-medium hover:bg-[var(--ask-ai-card-hover)]"
                    onClick={() => onOpenInConversation(tile.prompt, tile.content!)}
                  >
                    {t('assistant.viz.openInChat')}
                  </button>
                </div>
              ) : (
                <div className="flex flex-1 flex-col p-3">
                  <input
                    autoFocus={tile.editing}
                    value={tile.prompt}
                    disabled={tile.loading}
                    placeholder={t('assistant.viz.describePlaceholder')}
                    onChange={(e) =>
                      setTiles((prev) =>
                        prev.map((x, i) =>
                          i === index ? { ...x, prompt: e.target.value } : x,
                        ),
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void runTile(index)
                      }
                    }}
                    className="w-full rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-composer)] px-2.5 py-2 text-[13px] outline-none placeholder:text-[var(--ask-ai-muted)] focus:border-[color-mix(in_srgb,var(--brand-orange)_45%,var(--ask-ai-border))]"
                  />
                  <p className="mt-2 text-[11px] text-[var(--ask-ai-muted)]">
                    {t('assistant.viz.enterHint')}
                  </p>
                  {tile.error ? (
                    <p className="mt-2 text-[12px] text-red-600 dark:text-red-300">
                      {tile.error}
                    </p>
                  ) : null}
                </div>
              )}

              {/* Hover overlay caption → editable affordance when demo */}
              {showDemo ? (
                <div
                  className={cn(
                    'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[var(--ask-ai-card)] via-[var(--ask-ai-card)] to-transparent px-2.5 pb-2.5 pt-8 opacity-0 transition-opacity group-hover:opacity-100',
                  )}
                >
                  <p className="truncate text-center text-[11px] text-[var(--ask-ai-muted)]">
                    {t('assistant.viz.describePlaceholder')}
                  </p>
                </div>
              ) : null}

              {motionEnabled ? null : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
