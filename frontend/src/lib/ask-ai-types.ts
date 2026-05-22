export type AskAiMessageRole = 'user' | 'assistant'

export type AskAiMessageStatus = 'complete' | 'streaming' | 'error'

export type AskAiMessage = {
  id: string
  role: AskAiMessageRole
  content: string
  createdAt: string
  status?: AskAiMessageStatus
}

export type AskAiConversation = {
  id: string
  title: string
  messages: AskAiMessage[]
  createdAt: string
  updatedAt: string
}

export type AskAiStore = {
  version: 1
  activeConversationId: string | null
  conversations: AskAiConversation[]
}

export type AskAiConversationGroup = {
  label: string
  conversations: AskAiConversation[]
}
