import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type EditorFieldHitboxProps = {
  fieldKey: string
  listIndex?: number
  selected?: boolean
  onSelect?: (fieldKey: string, listIndex?: number) => void
  mode: 'editor' | 'preview'
  children: ReactNode
  className?: string
  as?: 'div' | 'span'
}

export function EditorFieldHitbox({
  fieldKey,
  listIndex,
  selected,
  onSelect,
  mode,
  children,
  className,
  as: Tag = 'div',
}: EditorFieldHitboxProps) {
  if (mode !== 'editor' || !onSelect) {
    return <>{children}</>
  }

  return (
    <Tag
      className={cn(
        'rounded-sm transition-[box-shadow,outline]',
        selected &&
          'outline outline-2 outline-[var(--editor-tree-accent)] outline-offset-[3px]',
        !selected &&
          'hover:outline hover:outline-1 hover:outline-[var(--editor-tree-accent)]/45 hover:outline-offset-[3px]',
        className,
      )}
      data-editor-field={fieldKey}
      data-editor-list-index={listIndex ?? undefined}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(fieldKey, listIndex)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.stopPropagation()
          onSelect(fieldKey, listIndex)
        }
      }}
      role="button"
      tabIndex={0}
    >
      {children}
    </Tag>
  )
}
