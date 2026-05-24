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
      className="ask-ai-fullscreen-root fixed inset-0 z-[200] flex items-center justify-center p-[clamp(10px,2.5vmin,32px)]"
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
          'ask-ai-fullscreen-panel ask-ai-shell relative z-10 flex h-[92svh] w-[min(94vw,1440px)] min-h-0 flex-col overflow-hidden',
          'rounded-[12px] border border-[var(--ask-ai-border)] sm:rounded-[14px]',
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
