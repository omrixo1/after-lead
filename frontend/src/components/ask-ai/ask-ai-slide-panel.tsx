import { Sheet, SheetContent } from '@/components/ui/sheet'
import { AskAiChatShell } from '@/components/ask-ai/ask-ai-chat-shell'
import { cn } from '@/lib/utils'

import './ask-ai.css'

type AskAiSlidePanelProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onExpand: () => void
}

export function AskAiSlidePanel({ open, onOpenChange, onExpand }: AskAiSlidePanelProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className={cn(
          'ask-ai-shell ask-ai-panel-sheet gap-0 border-l border-[var(--ask-ai-border)] p-0',
          '!w-[min(100vw,680px)] !max-w-[min(100vw,680px)]',
          'bg-[var(--ask-ai-bg)] text-[var(--ask-ai-text)] shadow-2xl',
          'dark:bg-[var(--ask-ai-bg)]',
        )}
        aria-describedby={undefined}
      >
        <AskAiChatShell
          variant="panel"
          onClosePanel={() => onOpenChange(false)}
          onExpandFullscreen={onExpand}
        />
      </SheetContent>
    </Sheet>
  )
}
