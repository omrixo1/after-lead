import type { Editor } from '@tiptap/react'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { whenEditorViewReady } from '@/lib/idea-dump-editor-view'
import { cn } from '@/lib/utils'

const MIN_WIDTH = 80
const MIN_HEIGHT = 60
const MAX_DISPLAY_WIDTH = 720

type ResizeCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

type ImageSelectionState = {
  pos: number
  img: HTMLImageElement
  rect: DOMRect
}

function getImageFromNodeDom(dom: Node | null): HTMLImageElement | null {
  if (!dom) return null
  if (dom instanceof HTMLImageElement) return dom
  if (dom instanceof HTMLElement) {
    const img = dom.querySelector('img.idea-dump-editor-image')
    return img instanceof HTMLImageElement ? img : null
  }
  return null
}

function getImageSelection(editor: Editor): ImageSelectionState | null {
  const { selection } = editor.state
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') {
    return null
  }
  const pos = selection.from
  let dom: Node | null = null
  try {
    dom = editor.view.nodeDOM(pos)
  } catch {
    return null
  }
  const img = getImageFromNodeDom(dom)
  if (!img) return null
  return { pos, img, rect: img.getBoundingClientRect() }
}

function ensureDisplayWidth(editor: Editor, pos: number, img: HTMLImageElement) {
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return
  if (node.attrs.width && node.attrs.height) return

  const apply = () => {
    const naturalW = img.naturalWidth
    const naturalH = img.naturalHeight
    if (naturalW <= 0 || naturalH <= 0) return

    const ratio = naturalW / naturalH
    const width = node.attrs.width
      ? Number(node.attrs.width)
      : Math.min(Math.max(naturalW, MIN_WIDTH), MAX_DISPLAY_WIDTH)
    const height = node.attrs.height
      ? Number(node.attrs.height)
      : Math.max(MIN_HEIGHT, Math.round(width / ratio))

    if (node.attrs.width === width && node.attrs.height === height) return

    editor
      .chain()
      .setNodeSelection(pos)
      .updateAttributes('image', { width, height })
      .run()
  }

  if (img.complete && img.naturalWidth > 0) {
    apply()
    return
  }

  img.addEventListener('load', apply, { once: true })
}

type IdeaDumpImageResizeOverlayProps = {
  editor: Editor | null
}

export function IdeaDumpImageResizeOverlay({ editor }: IdeaDumpImageResizeOverlayProps) {
  const [selection, setSelection] = useState<ImageSelectionState | null>(null)
  const normalizedPos = useRef<number | null>(null)

  const syncSelection = useCallback(() => {
    if (!editor) {
      setSelection(null)
      return
    }
    const next = getImageSelection(editor)
    if (!next) {
      setSelection(null)
      normalizedPos.current = null
      return
    }
    if (normalizedPos.current !== next.pos) {
      normalizedPos.current = next.pos
      ensureDisplayWidth(editor, next.pos, next.img)
    }
    setSelection({
      pos: next.pos,
      img: next.img,
      rect: next.img.getBoundingClientRect(),
    })
  }, [editor])

  useEffect(() => {
    if (!editor) return

    syncSelection()
    editor.on('selectionUpdate', syncSelection)

    const onViewportChange = () => syncSelection()
    window.addEventListener('scroll', onViewportChange, true)
    window.addEventListener('resize', onViewportChange)

    const disposeView = whenEditorViewReady(editor, (dom) => {
      const scrollRoot = dom.closest('.idea-dump-editor-scroll') ?? dom.closest('main')
      if (!scrollRoot) return

      /** Désélectionne l’image au scroll sans voler le focus (évite de bloquer la molette). */
      const onEditorScroll = () => {
        const { selection } = editor.state
        if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') {
          return
        }
        const after = Math.min(
          selection.from + selection.node.nodeSize,
          editor.state.doc.content.size,
        )
        const nextPos = Math.max(0, Math.min(after, editor.state.doc.content.size - 1))
        const tr = editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, nextPos),
        )
        editor.view.dispatch(tr)
        syncSelection()
      }

      scrollRoot.addEventListener('scroll', onEditorScroll, { passive: true })
      return () => scrollRoot.removeEventListener('scroll', onEditorScroll)
    })

    return () => {
      editor.off('selectionUpdate', syncSelection)
      window.removeEventListener('scroll', onViewportChange, true)
      window.removeEventListener('resize', onViewportChange)
      disposeView()
    }
  }, [editor, syncSelection])

  const startResize = useCallback(
    (corner: ResizeCorner, event: React.MouseEvent) => {
      if (!editor || !selection) return
      event.preventDefault()
      event.stopPropagation()

      const { pos, img } = selection
      const startX = event.clientX
      const startY = event.clientY
      const startW = img.offsetWidth
      const startH = img.offsetHeight
      const ratio = startW / Math.max(startH, 1)

      let committedWidth = startW
      let committedHeight = startH

      const onMove = (ev: MouseEvent) => {
        let dx = ev.clientX - startX
        let dy = ev.clientY - startY

        if (corner.includes('left')) dx = -dx
        if (corner.includes('top')) dy = -dy

        const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy * ratio
        committedWidth = Math.max(MIN_WIDTH, Math.round(startW + delta))
        committedHeight = Math.max(MIN_HEIGHT, Math.round(committedWidth / ratio))

        img.style.width = `${committedWidth}px`
        img.style.height = `${committedHeight}px`
        setSelection((s) =>
          s ? { ...s, rect: img.getBoundingClientRect() } : s,
        )
      }

      const onUp = () => {
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        img.style.width = ''
        img.style.height = ''
        editor
          .chain()
          .setNodeSelection(pos)
          .updateAttributes('image', {
            width: committedWidth,
            height: committedHeight,
          })
          .run()
        syncSelection()
      }

      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [editor, selection, syncSelection],
  )

  if (!selection) return null

  const { rect } = selection
  const handles: { corner: ResizeCorner; style: React.CSSProperties }[] = [
    { corner: 'top-left', style: { top: rect.top - 5, left: rect.left - 5 } },
    { corner: 'top-right', style: { top: rect.top - 5, left: rect.right - 5 } },
    { corner: 'bottom-left', style: { top: rect.bottom - 5, left: rect.left - 5 } },
    { corner: 'bottom-right', style: { top: rect.bottom - 5, left: rect.right - 5 } },
  ]

  return createPortal(
  <>
      <div
        className="pointer-events-none fixed z-[38] rounded-sm border-2 border-[#1F2937]/35"
        style={{
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        }}
        aria-hidden
      />
      {handles.map(({ corner, style }) => (
        <div
          key={corner}
          role="presentation"
          className={cn(
            'fixed z-[39] size-2.5 rounded-sm border-2 border-white bg-[#1F2937] shadow',
            'dark:border-card dark:bg-foreground',
            corner === 'top-left' && 'cursor-nwse-resize',
            corner === 'top-right' && 'cursor-nesw-resize',
            corner === 'bottom-left' && 'cursor-nesw-resize',
            corner === 'bottom-right' && 'cursor-nwse-resize',
          )}
          style={style}
          onMouseDown={(e) => startResize(corner, e)}
        />
      ))}
    </>,
    document.body,
  )
}
