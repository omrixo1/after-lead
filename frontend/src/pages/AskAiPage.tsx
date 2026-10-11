import { AskAiChatShell } from '@/components/ask-ai/ask-ai-chat-shell'

/** Enveloppe flex pour que le shell After Lead AI remplisse `main` sans faire défiler la page. */
export function AskAiPage() {
  return (
    <div className="ask-ai-page-root relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <AskAiChatShell />
    </div>
  )
}
