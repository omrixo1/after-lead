import { ASK_AI_SUGGESTIONS } from '@/lib/ask-ai-suggestions'
import { cn } from '@/lib/utils'

export function AskAiSuggestionChips({
  onSelect,
  className,
}: {
  onSelect: (prompt: string) => void
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-2 pt-3',
        className,
      )}
    >
      {ASK_AI_SUGGESTIONS.map((item) => {
        const Icon = item.icon
        return (
          <button
            key={item.label}
            type="button"
            onClick={() => onSelect(item.prompt)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border border-[var(--ask-ai-chip-border)]',
              'bg-transparent px-4 py-2 text-sm text-[var(--ask-ai-text)] transition-colors',
              'hover:bg-[var(--ask-ai-chip-hover)]',
            )}
          >
            <Icon className="size-4 shrink-0 text-[var(--ask-ai-muted)]" aria-hidden />
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
