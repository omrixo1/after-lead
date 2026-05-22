/** Overlay plein écran (au-dessus du hub / sidebar). */
export const IDEA_DUMP_COMPOSE_SHELL_CLASS =
  'idea-dump-compose-shell fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#F5F6F8] dark:bg-background'

/** Racine compose : empêche le scroll de la page (scroll réservé à l’éditeur). */
export const IDEA_DUMP_COMPOSE_ROOT_CLASS =
  'relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#F5F6F8] dark:bg-background'

/** Barre de format compose : hors zone scroll, toujours sous l’en-tête titre. */
export const IDEA_DUMP_COMPOSE_TOOLBAR_CLASS =
  'idea-dump-compose-toolbar shrink-0 z-[29] border-b border-[#E8EAED] bg-white shadow-sm backdrop-blur-sm dark:border-border dark:bg-card supports-[backdrop-filter]:bg-white/95 dark:supports-[backdrop-filter]:bg-card/95'

/** Zone scroll TipTap en compose. */
export const IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS =
  'idea-dump-editor-scroll idea-dump-editor-surface idea-dump-editor-surface--compose min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain'

/** @deprecated Utiliser IDEA_DUMP_COMPOSE_TOOLBAR_CLASS */
export const IDEA_DUMP_COMPOSE_STICKY_TOOLBAR_CLASS = IDEA_DUMP_COMPOSE_TOOLBAR_CLASS

/** @deprecated */
export const IDEA_DUMP_COMPOSE_SCROLL_CLASS = IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS

/** @deprecated */
export const IDEA_DUMP_COMPOSE_EDITOR_SURFACE_CLASS = IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS
