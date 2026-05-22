import type { Editor } from '@tiptap/react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Button } from '@/components/ui/button'
import { whenEditorViewReady } from '@/lib/idea-dump-editor-view'
import { runTableCommand } from '@/lib/idea-dump-table-utils'
import { cn } from '@/lib/utils'

const HIDE_DELAY_MS = 180
const TABLE_SELECTOR = 'table.idea-dump-editor-table'

type IdeaDumpTableHoverMenuProps = {
  editor: Editor | null
}

export function IdeaDumpTableHoverMenu({ editor }: IdeaDumpTableHoverMenuProps) {
  const [tableEl, setTableEl] = useState<HTMLTableElement | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [isHovering, setIsHovering] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tablePendingDelete = useRef<HTMLTableElement | null>(null)

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
  }, [])

  const hideMenu = useCallback(() => {
    setIsHovering(false)
    setTableEl(null)
    setRect(null)
  }, [])

  const scheduleHide = useCallback(() => {
    if (confirmOpen) return
    clearHideTimer()
    hideTimer.current = setTimeout(hideMenu, HIDE_DELAY_MS)
  }, [clearHideTimer, confirmOpen, hideMenu])

  const showForTable = useCallback(
    (table: HTMLTableElement) => {
      if (confirmOpen) return
      clearHideTimer()
      setIsHovering(true)
      setTableEl(table)
      setRect(table.getBoundingClientRect())
    },
    [clearHideTimer, confirmOpen],
  )

  const isMovingToMenu = useCallback((related: EventTarget | null) => {
    return related instanceof Element && !!related.closest('[data-idea-table-menu]')
  }, [])

  useEffect(() => {
    if (!editor) return

    return whenEditorViewReady(editor, (root) => {
    const onMouseOver = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const table = target.closest(TABLE_SELECTOR)
      if (!table || !(table instanceof HTMLTableElement) || !root.contains(table)) return
      showForTable(table)
    }

    const onMouseOut = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const table = target.closest(TABLE_SELECTOR)
      if (!table || !(table instanceof HTMLTableElement)) return
      const related = event.relatedTarget
      if (table.contains(related as Node) || isMovingToMenu(related)) return
      scheduleHide()
    }

    root.addEventListener('mouseover', onMouseOver)
    root.addEventListener('mouseout', onMouseOut)
    return () => {
      root.removeEventListener('mouseover', onMouseOver)
      root.removeEventListener('mouseout', onMouseOut)
    }
    })
  }, [editor, showForTable, scheduleHide, isMovingToMenu])

  useEffect(() => {
    if (!editor) return
    const onSelectionUpdate = () => {
      if (!isHovering) scheduleHide()
    }
    editor.on('selectionUpdate', onSelectionUpdate)
    return () => {
      editor.off('selectionUpdate', onSelectionUpdate)
    }
  }, [editor, isHovering, scheduleHide])

  useEffect(() => {
    if (!tableEl || !isHovering) return
    tableEl.classList.add('idea-dump-table-hovered')
    return () => tableEl.classList.remove('idea-dump-table-hovered')
  }, [tableEl, isHovering])

  useEffect(() => {
    if (!tableEl || !isHovering) return
    const update = () => setRect(tableEl.getBoundingClientRect())
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [tableEl, isHovering])

  useEffect(() => () => clearHideTimer(), [clearHideTimer])

  function openDeleteConfirm() {
    if (!tableEl) return
    tablePendingDelete.current = tableEl
    clearHideTimer()
    setConfirmOpen(true)
  }

  function confirmDelete() {
    const table = tablePendingDelete.current
    if (editor && table) {
      runTableCommand(editor, table, () => editor.chain().focus().deleteTable().run())
    }
    tablePendingDelete.current = null
    setConfirmOpen(false)
    hideMenu()
  }

  function cancelDelete() {
    tablePendingDelete.current = null
    setConfirmOpen(false)
  }

  const hoverButton =
    editor && tableEl && rect && isHovering && !confirmOpen
      ? createPortal(
          <Button
            type="button"
            data-idea-table-menu
            variant="ghost"
            size="icon-sm"
            className="fixed z-40 size-8 border border-[#E8EAED] bg-white text-destructive shadow-md hover:bg-[#FEF2F2] hover:text-destructive dark:border-border dark:bg-card"
            style={{
              top: Math.max(8, rect.top - 4),
              left: rect.right - 8,
              transform: 'translate(-100%, -100%)',
            }}
            title="Supprimer le tableau"
            aria-label="Supprimer le tableau"
            onMouseEnter={() => {
              clearHideTimer()
              setIsHovering(true)
            }}
            onMouseLeave={scheduleHide}
            onClick={openDeleteConfirm}
          >
            <Trash2 className="size-4" />
          </Button>,
          document.body,
        )
      : null

  return (
    <>
      {hoverButton}
      <DialogPrimitive.Root open={confirmOpen} onOpenChange={(open) => !open && cancelDelete()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
          <DialogPrimitive.Content
            className={cn(
              'fixed left-1/2 top-1/2 z-50 w-[min(360px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
              'rounded-2xl border border-[#E8EAED]/80 bg-white p-0 shadow-2xl outline-none dark:border-border dark:bg-card',
            )}
          >
            <div className="px-5 py-4">
              <DialogPrimitive.Title className="text-base font-semibold text-[#121212] dark:text-foreground">
                Supprimer le tableau ?
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-2 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action est irréversible. Le tableau et tout son contenu seront supprimés.
              </DialogPrimitive.Description>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#F0F1F3] px-5 py-4 dark:border-border">
              <Button type="button" variant="ghost" onClick={cancelDelete}>
                Annuler
              </Button>
              <Button type="button" variant="destructive" onClick={confirmDelete}>
                Supprimer
              </Button>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}
