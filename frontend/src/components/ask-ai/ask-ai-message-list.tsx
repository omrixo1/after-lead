import { useEffect, useRef } from 'react'

import { AskAiMessageBubble } from '@/components/ask-ai/ask-ai-message-bubble'
import type { AskAiMessage } from '@/lib/ask-ai-types'

export function AskAiMessageList({
  messages,
  userInitials,
  userLabel,
}: {
  messages: AskAiMessage[]
  userInitials: string
  userLabel?: string
}) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const end = endRef.current
    const scroller = end?.closest('.ask-ai-messages-scroll')
    if (!end || !scroller) return
    const endRect = end.getBoundingClientRect()
    const scrollRect = scroller.getBoundingClientRect()
    const top = scroller.scrollTop + (endRect.bottom - scrollRect.bottom) + 16
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }, [messages])

  return (
    <div className="mx-auto w-full max-w-3xl pb-2 pt-2">
      {messages.map((message) => (
        <AskAiMessageBubble
          key={message.id}
          message={message}
          userInitials={userInitials}
          userLabel={userLabel}
        />
      ))}
      <div ref={endRef} className="h-4 shrink-0" aria-hidden />
    </div>
  )
}
