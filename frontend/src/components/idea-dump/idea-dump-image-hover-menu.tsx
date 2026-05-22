import type { Editor } from '@tiptap/react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { deleteIdeaDumpAsset } from '@/lib/idea-dump-api'
import { extractIdeaDumpAssetId } from '@/lib/idea-dump-asset-utils'
import {
  invalidateIdeaDumpAssetCache,
  revokeIdeaDumpMediaBlob,
} from '@/lib/idea-dump-authenticated-media'
import { whenEditorViewReady } from '@/lib/idea-dump-editor-view'
import { deleteImageElement, findImagePos } from '@/lib/idea-dump-image-utils'
import { cn } from '@/lib/utils'

const HIDE_DELAY_MS = 180
const IMAGE_SELECTOR = 'img.idea-dump-editor-image'

type IdeaDumpImageHoverMenuProps = {
  editor: Editor | null
}

export function IdeaDumpImageHoverMenu({ editor }: IdeaDumpImageHoverMenuProps) {
  const { token } = useAuth()
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [isHovering, setIsHovering] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const imagePendingDelete = useRef<HTMLImageElement | null>(null)

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
  }, [])

  const hideMenu = useCallback(() => {
    setIsHovering(false)
    setImageEl(null)
    setRect(null)
  }, [])

  const scheduleHide = useCallback(() => {
    if (confirmOpen) return
    clearHideTimer()
    hideTimer.current = setTimeout(hideMenu, HIDE_DELAY_MS)
  }, [clearHideTimer, confirmOpen, hideMenu])

  const showForImage = useCallback(
    (img: HTMLImageElement) => {
      if (confirmOpen) return
      clearHideTimer()
      setIsHovering(true)
      setImageEl(img)
      setRect(img.getBoundingClientRect())
    },
    [clearHideTimer, confirmOpen],
  )

  const isMovingToMenu = useCallback((related: EventTarget | null) => {
    return related instanceof Element && !!related.closest('[data-idea-image-menu]')
  }, [])

  useEffect(() => {
    if (!editor) return

    return whenEditorViewReady(editor, (root) => {
    const onMouseOver = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const img = target.closest(IMAGE_SELECTOR)
      if (!img || !(img instanceof HTMLImageElement) || !root.contains(img)) return
      showForImage(img)
    }

    const onMouseOut = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const img = target.closest(IMAGE_SELECTOR)
      if (!img || !(img instanceof HTMLImageElement)) return
      const related = event.relatedTarget
      if (img.contains(related as Node) || isMovingToMenu(related)) return
      scheduleHide()
    }

    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const img = target.closest(IMAGE_SELECTOR)
      if (!img || !(img instanceof HTMLImageElement) || !root.contains(img)) return
      const pos = findImagePos(editor, img)
      if (pos != null) {
        editor.chain().focus().setNodeSelection(pos).run()
      }
    }

    root.addEventListener('mouseover', onMouseOver)
    root.addEventListener('mouseout', onMouseOut)
    root.addEventListener('click', onClick, true)
    return () => {
      root.removeEventListener('mouseover', onMouseOver)
      root.removeEventListener('mouseout', onMouseOut)
      root.removeEventListener('click', onClick, true)
    }
    })
  }, [editor, showForImage, scheduleHide, isMovingToMenu])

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
    if (!imageEl || !isHovering) return
    imageEl.classList.add('idea-dump-image-hovered')
    return () => imageEl.classList.remove('idea-dump-image-hovered')
  }, [imageEl, isHovering])

  useEffect(() => {
    if (!imageEl || !isHovering) return
    const update = () => setRect(imageEl.getBoundingClientRect())
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [imageEl, isHovering])

  useEffect(() => () => clearHideTimer(), [clearHideTimer])

  function openDeleteConfirm() {
    if (!imageEl) return
    imagePendingDelete.current = imageEl
    clearHideTimer()
    setConfirmOpen(true)
  }

  async function confirmDelete() {
    const img = imagePendingDelete.current
    if (editor && img) {
      const assetId = extractIdeaDumpAssetId(img.getAttribute('src'))
      const displaySrc = img.currentSrc || img.src
      if (displaySrc.startsWith('blob:')) {
        revokeIdeaDumpMediaBlob(displaySrc)
      }
      if (token && assetId) {
        try {
          await deleteIdeaDumpAsset(token, assetId)
          invalidateIdeaDumpAssetCache(assetId)
        } catch {
          // La sauvegarde + reconcile backend nettoiera aussi si possible.
        }
      }
      deleteImageElement(editor, img)
    }
    imagePendingDelete.current = null
    setConfirmOpen(false)
    hideMenu()
  }

  function cancelDelete() {
    imagePendingDelete.current = null
    setConfirmOpen(false)
  }

  const hoverButton =
    editor && imageEl && rect && isHovering && !confirmOpen
      ? createPortal(
          <Button
            type="button"
            data-idea-image-menu
            variant="ghost"
            size="icon-sm"
            className="fixed z-40 size-8 border border-[#E8EAED] bg-white text-destructive shadow-md hover:bg-[#FEF2F2] hover:text-destructive dark:border-border dark:bg-card"
            style={{
              top: Math.max(8, rect.top - 4),
              left: rect.right - 8,
              transform: 'translate(-100%, -100%)',
            }}
            title="Supprimer l'image"
            aria-label="Supprimer l'image"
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
                Supprimer l&apos;image ?
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-2 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action est irréversible.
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
