import { Check, Copy } from 'lucide-react'
import { useCallback, useState } from 'react'

import { AskAiMarkdownLite } from '@/components/ask-ai/ask-ai-markdown-lite'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/Skeleton'
import type { AskAiMessage } from '@/lib/ask-ai-types'
import { cn } from '@/lib/utils'

export function AskAiMessageBubble({
  message,
}: {
  message: AskAiMessage
  userInitials?: string
  userLabel?: string
}) {
  const [copied, setCopied] = useState(false)
  const isUser = message.role === 'user'
  const isStreaming = message.status === 'streaming' && !message.content

  const copy = useCallback(async () => {
    if (!message.content) return
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* ignore */
    }
  }, [message.content])

  if (isUser) {
    return (
      <div className="flex justify-end px-4 py-2 sm:px-6">
        <div
          className={cn(
            'max-w-[min(85%,42rem)] rounded-[20px] bg-[var(--ask-ai-user-bubble)] px-4 py-2.5',
            'text-[15px] leading-relaxed text-[var(--ask-ai-text)]',
          )}
        >
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="group px-4 py-3 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        {isStreaming ? (
          <div className="space-y-2 py-1" aria-busy aria-label="Réponse en cours">
            <Skeleton className="h-3.5 w-full max-w-md bg-[var(--ask-ai-surface)]" />
            <Skeleton className="h-3.5 w-5/6 max-w-sm bg-[var(--ask-ai-surface)]" />
            <Skeleton className="h-3.5 w-2/3 max-w-xs bg-[var(--ask-ai-surface)]" />
          </div>
        ) : (
          <>
            <AskAiMarkdownLite content={message.content} />
            {message.status === 'streaming' ? (
              <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-[var(--ask-ai-text)]" />
            ) : null}
          </>
        )}
        {message.content && message.status !== 'streaming' ? (
          <div className="mt-2 flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]"
              onClick={() => void copy()}
            >
              {copied ? (
                <Check className="size-3.5" aria-hidden />
              ) : (
                <Copy className="size-3.5" aria-hidden />
              )}
              {copied ? 'Copié' : 'Copier'}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
