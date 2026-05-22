import { Sparkles } from 'lucide-react'

import { cn } from '@/lib/utils'

export function AskAiAssistantAvatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-flex size-8 shrink-0 items-center justify-center rounded-full',
        'bg-gradient-to-br from-[#1F2937] to-[#374151] text-white',
        'ring-2 ring-[var(--ask-ai-avatar-ring)] shadow-[0_1px_3px_rgba(15,23,42,0.1)]',
        'dark:from-[var(--ask-ai-primary)] dark:to-[var(--ask-ai-primary)]/80 dark:text-[var(--ask-ai-primary-fg)] dark:shadow-none',
        className,
      )}
      aria-hidden
    >
      <Sparkles className="size-4" strokeWidth={2} />
    </span>
  )
}
