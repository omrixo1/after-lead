import { MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { AskAiConversationGroup } from '@/lib/ask-ai-types'
import { cn } from '@/lib/utils'

export function AskAiConversationSidebar({
  groups,
  activeId,
  query,
  onQueryChange,
  onNewChat,
  onSelect,
  onDelete,
  onRename,
  collapsed,
  onToggleCollapse,
  className,
}: {
  groups: AskAiConversationGroup[]
  activeId: string | null
  query: string
  onQueryChange: (q: string) => void
  onNewChat: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => void
  collapsed?: boolean
  onToggleCollapse?: () => void
  className?: string
}) {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [searchOpen, setSearchOpen] = useState(Boolean(query))

  const startRename = (id: string, title: string) => {
    setRenamingId(id)
    setRenameDraft(title)
  }

  const commitRename = (id: string) => {
    onRename(id, renameDraft)
    setRenamingId(null)
    setRenameDraft('')
  }

  if (collapsed) {
    return (
      <div
        className={cn(
          'flex h-full min-h-0 w-[52px] shrink-0 flex-col items-center gap-2 overflow-hidden bg-[var(--ask-ai-sidebar)] py-3 transition-[width] duration-200 ease-out',
          className,
        )}
      >
        {onToggleCollapse ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]"
            onClick={onToggleCollapse}
            aria-label="Afficher l'historique"
          >
            <PanelLeftOpen className="size-4" aria-hidden />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 rounded-lg text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)]"
          onClick={onNewChat}
          aria-label="Nouvelle conversation"
        >
          <Plus className="size-5" aria-hidden />
        </Button>
      </div>
    )
  }

  return (
    <aside
      className={cn(
        'flex h-full min-h-0 w-[260px] shrink-0 flex-col overflow-hidden bg-[var(--ask-ai-sidebar)] transition-[width] duration-200 ease-out',
        className,
      )}
    >
      {onToggleCollapse ? (
        <div className="flex shrink-0 items-center justify-end border-b border-[var(--ask-ai-border)] px-2 py-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]"
            onClick={onToggleCollapse}
            aria-label="Masquer l'historique"
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </Button>
        </div>
      ) : null}
      <div className="flex shrink-0 flex-col gap-1 p-2">
        <Button
          type="button"
          variant="ghost"
          className="h-10 w-full justify-start gap-2.5 rounded-lg px-3 text-sm font-normal text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)]"
          onClick={onNewChat}
        >
          <Plus className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          Nouvelle conversation
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-10 w-full justify-start gap-2.5 rounded-lg px-3 text-sm font-normal text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)]"
          onClick={() => setSearchOpen((v) => !v)}
        >
          <Search className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          Rechercher
        </Button>
        {searchOpen ? (
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Rechercher dans les chats…"
            className="h-9 rounded-lg border-0 bg-[var(--ask-ai-surface)] px-3 text-sm text-[var(--ask-ai-text)] placeholder:text-[var(--ask-ai-muted)] focus-visible:ring-1 focus-visible:ring-[var(--ask-ai-border)]"
            aria-label="Rechercher dans les conversations"
          />
        ) : null}
      </div>

      <div
        className="ask-ai-sidebar-scroll h-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-3"
        onWheel={(e) => e.stopPropagation()}
      >
        {groups.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-[var(--ask-ai-muted)]">
            Aucune conversation
          </p>
        ) : (
          <div className="space-y-4 pt-1">
            {groups.map((group) => (
              <div key={group.label}>
                <p className="px-3 pb-2 text-xs font-medium text-[var(--ask-ai-muted)]">
                  {group.label === "Aujourd'hui" ? 'Récents' : group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.conversations.map((conv) => {
                    const active = conv.id === activeId
                    const renaming = renamingId === conv.id
                    return (
                      <li key={conv.id} className="group/item relative">
                        {renaming ? (
                          <form
                            className="px-1"
                            onSubmit={(e) => {
                              e.preventDefault()
                              commitRename(conv.id)
                            }}
                          >
                            <Input
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => commitRename(conv.id)}
                              className="h-8 border-0 bg-[var(--ask-ai-surface)] text-sm text-[var(--ask-ai-text)]"
                              aria-label="Renommer la conversation"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelect(conv.id)}
                            className={cn(
                              'w-full rounded-lg px-3 py-2 pr-9 text-left text-sm leading-snug transition-colors',
                              active
                                ? 'bg-[var(--ask-ai-active)] font-medium text-[var(--ask-ai-text)] shadow-[var(--ask-ai-active-shadow)] ring-1 ring-[var(--ask-ai-border)]'
                                : 'text-[var(--ask-ai-text)]/90 hover:bg-[var(--ask-ai-hover)]',
                            )}
                          >
                            <span className="line-clamp-1">{conv.title}</span>
                          </button>
                        )}
                        {!renaming ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className={cn(
                                  'absolute right-1 top-1/2 size-7 -translate-y-1/2 text-[var(--ask-ai-muted)] opacity-0 hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)] group-hover/item:opacity-100',
                                  active && 'opacity-100',
                                )}
                                aria-label="Actions conversation"
                              >
                                <MoreHorizontal className="size-4" aria-hidden />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem
                                onClick={() => startRename(conv.id, conv.title)}
                              >
                                <Pencil className="size-4" aria-hidden />
                                Renommer
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => onDelete(conv.id)}
                              >
                                <Trash2 className="size-4" aria-hidden />
                                Supprimer
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
