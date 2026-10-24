import { useMotionEnabled } from '@afterlead/ui'
import { Loader2, Sparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'

import { AskAiMarkdown } from '@/components/ask-ai/ask-ai-markdown'
import { VIZ_TILE_PRESETS } from '@/components/ask-ai/ask-ai-suggestions'
import { useAskAiSession } from '@/components/ask-ai/ask-ai-session-context'
import { useAuth } from '@/auth/auth-context'
import { streamAiChat, type AiEntity } from '@/lib/ask-ai-api'
import { getAppLocale, useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type TileState = {
  prompt: string
  loading: boolean
  content: string | null
  error: string | null
}

const emptyTile = (prompt = ''): TileState => ({
  prompt,
  loading: false,
  content: null,
  error: null,
})

/**
 * Tiles « Décrivez, on visualise » — génèrent un tableau/KPI via les tools read-only.
 * Respecte les permissions serveur (finance OWNER/ADMIN, etc.).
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
  const [tiles, setTiles] = useState<TileState[]>(() =>
    VIZ_TILE_PRESETS.map(() => emptyTile('')),
  )

  const role = user?.membershipRole ?? null
  const canFinance = role === 'OWNER' || role === 'TENANT_ADMIN'

  const runTile = async (index: number) => {
    if (!token) return
    const prompt = tiles[index].prompt.trim()
    if (!prompt || tiles[index].loading) return

    // Soft client hint — server still enforces
    if (!canFinance && /finance|encaissement|dépense|salary|salaire/i.test(prompt)) {
      setTiles((prev) =>
        prev.map((tile, i) =>
          i === index
            ? {
                ...tile,
                error: t('assistant.viz.permissionDenied'),
                content: null,
              }
            : tile,
        ),
      )
      return
    }

    setTiles((prev) =>
      prev.map((tile, i) =>
        i === index
          ? { ...tile, loading: true, error: null, content: null }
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

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {tiles.map((tile, index) => {
        const preset = VIZ_TILE_PRESETS[index]
        return (
          <div
            key={preset.id}
            className="flex min-h-[180px] flex-col rounded-2xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] p-3"
          >
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--ask-ai-muted)]">
              <Sparkles className="size-3 text-[var(--brand-orange)]" />
              {t('assistant.viz.tileLabel', { n: String(index + 1) })}
            </div>
            <textarea
              value={tile.prompt}
              disabled={tile.loading}
              placeholder={t(preset.placeholderKey)}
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
              className="min-h-[52px] w-full resize-none rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-composer)] px-2.5 py-2 text-[13px] outline-none placeholder:text-[var(--ask-ai-muted)] focus:border-[color-mix(in_srgb,var(--brand-orange)_40%,var(--ask-ai-border))]"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={tile.loading || !tile.prompt.trim()}
                onClick={() => void runTile(index)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium',
                  tile.loading || !tile.prompt.trim()
                    ? 'cursor-not-allowed bg-neutral-200 text-neutral-400 dark:bg-white/10'
                    : 'bg-[var(--ask-ai-accent)] text-[var(--ask-ai-accent-fg)]',
                )}
              >
                {tile.loading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Sparkles className="size-3.5" />
                )}
                {t('assistant.viz.generate')}
              </button>
              {tile.content ? (
                <button
                  type="button"
                  className="h-8 rounded-lg border border-[var(--ask-ai-border)] px-2.5 text-[12px] font-medium hover:bg-[var(--ask-ai-card-hover)]"
                  onClick={() =>
                    onOpenInConversation(tile.prompt, tile.content!)
                  }
                >
                  {t('assistant.viz.openInChat')}
                </button>
              ) : null}
            </div>
            <AnimatePresence mode="wait">
              {tile.error ? (
                <motion.p
                  key="err"
                  initial={motionEnabled ? { opacity: 0 } : false}
                  animate={{ opacity: 1 }}
                  className="mt-2 text-[12px] text-red-600 dark:text-red-300"
                >
                  {tile.error}
                </motion.p>
              ) : tile.content ? (
                <motion.div
                  key="content"
                  initial={motionEnabled ? { opacity: 0, y: 6 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-2 max-h-40 overflow-auto rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-composer)] p-2"
                >
                  <AskAiMarkdown content={tile.content} />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        )
      })}
    </div>
  )
}
