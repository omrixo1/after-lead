import type { LucideIcon } from 'lucide-react'

import { ASK_AI_SUGGESTIONS } from '@/lib/ask-ai-suggestions'
import { cn } from '@/lib/utils'

export function AskAiQuickActions({
  onSelect,
  className,
}: {
  onSelect: (prompt: string) => void
  className?: string
}) {
  return (
    <ul className={cn('flex w-full max-w-md flex-col gap-2', className)}>
      {ASK_AI_SUGGESTIONS.map((item) => (
        <li key={item.label}>
          <QuickActionCard
            icon={item.icon}
            title={item.label}
            description={item.prompt}
            onClick={() => onSelect(item.prompt)}
          />
        </li>
      ))}
    </ul>
  )
}

function QuickActionCard({
  icon: Icon,
  title,
  description,
  onClick,
}: {
  icon: LucideIcon
  title: string
  description: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border border-[var(--ask-ai-border)]',
        'bg-[var(--ask-ai-surface)] px-3.5 py-3 text-left transition-colors',
        'hover:border-[var(--ask-ai-muted)]/30 hover:bg-[var(--ask-ai-hover)]',
      )}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          'bg-[var(--ask-ai-hover)] text-[var(--ask-ai-text)]',
        )}
      >
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </span>
      <span className="min-w-0 flex-1 pt-0.5">
        <span className="block text-sm font-medium text-[var(--ask-ai-text)]">{title}</span>
        <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--ask-ai-muted)]">
          {description}
        </span>
      </span>
    </button>
  )
}
