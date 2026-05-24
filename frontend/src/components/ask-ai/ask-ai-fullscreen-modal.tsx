import { useEffect } from 'react'
import { createPortal } from 'react-dom'

import { AskAiChatShell } from '@/components/ask-ai/ask-ai-chat-shell'
import { cn } from '@/lib/utils'

import './ask-ai.css'

type AskAiFullscreenModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onMinimize: () => void
}

export function AskAiFullscreenModal({
  open,
  onOpenChange,
  onMinimize,
}: AskAiFullscreenModalProps) {
  useEffect(() => {
    if (!open) return
    document.documentElement.classList.add('ask-ai-fullscreen-lock')
    return () => {
      document.documentElement.classList.remove('ask-ai-fullscreen-lock')
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onOpenChange])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="ask-ai-fullscreen-root fixed inset-0 z-[200] flex items-stretch justify-center p-2.5 sm:p-4 md:p-5 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="After Lead AI"
    >
      <div
        className="ask-ai-fullscreen-backdrop absolute inset-0 bg-black/55 backdrop-blur-[3px]"
        aria-hidden
        onClick={() => onOpenChange(false)}
      />
      <div
        className={cn(
          'ask-ai-fullscreen-panel ask-ai-shell relative z-10 flex h-full w-full min-h-0 max-w-[min(100%,1440px)] flex-col overflow-hidden',
          'rounded-[18px] border border-[var(--ask-ai-border)] sm:rounded-[22px]',
          'bg-[var(--ask-ai-bg)] text-[var(--ask-ai-text)]',
          'shadow-[0_28px_90px_rgba(0,0,0,0.42),0_0_0_1px_rgba(255,255,255,0.04)_inset]',
          'dark:shadow-[0_32px_100px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.06)_inset]',
        )}
      >
        <AskAiChatShell
          variant="fullscreen"
          onCloseFullscreen={() => onOpenChange(false)}
          onMinimizeFullscreen={onMinimize}
        />
      </div>
    </div>,
    document.body,
  )
}
