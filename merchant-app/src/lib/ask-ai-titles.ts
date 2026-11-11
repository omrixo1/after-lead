import { translate, type MessageKey } from '@/lib/i18n'
import { createStoredTextLocalizer } from '@/lib/stored-text-i18n'

const DEFAULT_TITLE_KEY = 'assistant.newChat' satisfies MessageKey

/** Conversation title in the UI language when it is the stored default (« Nouvelle conversation »). */
export const localizeConversationTitle = createStoredTextLocalizer({
  dicts: (['fr', 'en', 'ar'] as const).map((locale) => ({
    [DEFAULT_TITLE_KEY]: translate(locale, DEFAULT_TITLE_KEY),
  })),
  keys: [DEFAULT_TITLE_KEY],
  varPattern: '',
})
