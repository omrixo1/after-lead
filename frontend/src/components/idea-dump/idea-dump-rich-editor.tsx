import Color from '@tiptap/extension-color'
import FontFamily from '@tiptap/extension-font-family'
import Highlight from '@tiptap/extension-highlight'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { Table } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableRow } from '@tiptap/extension-table-row'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import Underline from '@tiptap/extension-underline'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef, useState } from 'react'

import { IdeaDumpImage } from '@/components/idea-dump/idea-dump-image'
import { FontSize } from '@/components/idea-dump/idea-dump-font-size'
import { IdeaDumpInsertTableDialog } from '@/components/idea-dump/idea-dump-insert-table-dialog'
import { IdeaDumpRichToolbar } from '@/components/idea-dump/idea-dump-rich-toolbar'
import { IdeaDumpImageHoverMenu } from '@/components/idea-dump/idea-dump-image-hover-menu'
import { IdeaDumpImageResizeOverlay } from '@/components/idea-dump/idea-dump-image-resize-overlay'
import { IdeaDumpTableHoverMenu } from '@/components/idea-dump/idea-dump-table-hover-menu'
import {
  whenEditorCommandReady,
  whenEditorViewReady,
  safeGetEditorHtml,
} from '@/lib/idea-dump-editor-view'
import { isEmptyEditorHtml } from '@/lib/idea-dump-html'
import { insertImageFileInEditor } from '@/lib/idea-dump-image-insert'
import { cn } from '@/lib/utils'

import {
  IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS,
  IDEA_DUMP_COMPOSE_TOOLBAR_CLASS,
} from '@/components/idea-dump/idea-dump-compose-layout'

import './idea-dump-rich-editor.css'

export {
  IDEA_DUMP_COMPOSE_TOOLBAR_CLASS,
  IDEA_DUMP_COMPOSE_STICKY_TOOLBAR_CLASS,
} from '@/components/idea-dump/idea-dump-compose-layout'

type IdeaDumpRichEditorProps = {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  textColor?: string
  placeholderColor?: string
  editorBg?: string
  className?: string
  editorKey?: string
  /** Compose : barre de format sticky en haut de la zone scrollable. */
  pinToolbar?: boolean
  /** Téléverse les images vers S3 (retourne l’URL à insérer). */
  uploadImage?: (file: File) => Promise<string>
  onEditorReady?: (editor: Editor | null) => void
}

export function IdeaDumpRichEditor({
  value,
  onChange,
  placeholder = 'Commencez à écrire…',
  textColor,
  placeholderColor,
  editorBg,
  className,
  editorKey = 'default',
  pinToolbar = false,
  uploadImage,
  onEditorReady,
}: IdeaDumpRichEditorProps) {
  const editorRef = useRef<Editor | null>(null)
  const onEditorReadyRef = useRef(onEditorReady)
  onEditorReadyRef.current = onEditorReady
  const uploadImageRef = useRef(uploadImage)
  uploadImageRef.current = uploadImage
  const [insertTableOpen, setInsertTableOpen] = useState(false)

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
        }),
        IdeaDumpImage.configure({
          inline: false,
          allowBase64: true,
          resize: false,
          HTMLAttributes: { class: 'idea-dump-editor-image' },
        }),
        Underline,
        TextStyle,
        Color,
        FontFamily,
        FontSize,
        Highlight.configure({ multicolor: true }),
        Table.configure({
          resizable: false,
          allowTableNodeSelection: true,
          HTMLAttributes: { class: 'idea-dump-editor-table' },
        }),
        TableRow,
        TableHeader,
        TableCell,
        TextAlign.configure({ types: ['heading', 'paragraph', 'tableCell', 'tableHeader'] }),
        Link.configure({
          openOnClick: false,
          enableClickSelection: true,
          HTMLAttributes: {
            class: 'idea-dump-editor-link',
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        }),
        Placeholder.configure({ placeholder }),
      ],
      content: value || '',
      onCreate: ({ editor: ed }) => {
        editorRef.current = ed
        onEditorReadyRef.current?.(ed)
      },
      onDestroy: () => {
        editorRef.current = null
      },
      editorProps: {
        attributes: {
          class: 'idea-dump-prose min-h-full outline-none',
          style: [
            textColor ? `color: ${textColor}` : '',
            placeholderColor ? `--idea-placeholder: ${placeholderColor}` : '',
          ]
            .filter(Boolean)
            .join('; '),
        },
        handleDrop: (_view, event, _slice, moved) => {
          if (moved || !editorRef.current) return false
          const file = Array.from(event.dataTransfer?.files ?? []).find((f) =>
            f.type.startsWith('image/'),
          )
          if (!file) return false
          event.preventDefault()
          void insertImageFileInEditor(editorRef.current, file, {
            upload: uploadImageRef.current
              ? (f) => uploadImageRef.current!(f)
              : undefined,
          }).catch(() => {})
          return true
        },
        handlePaste: (_view, event) => {
          const ed = editorRef.current
          if (!ed) return false
          const items = event.clipboardData?.items
          if (!items) return false
          for (const item of items) {
            if (!item.type.startsWith('image/')) continue
            const file = item.getAsFile()
            if (!file) continue
            event.preventDefault()
            void insertImageFileInEditor(ed, file, {
              upload: uploadImageRef.current
                ? (f) => uploadImageRef.current!(f)
                : undefined,
            }).catch(() => {})
            return true
          }
          return false
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (ed.isDestroyed) return
        const html = safeGetEditorHtml(ed)
        if (html === null) return
        onChange(isEmptyEditorHtml(html) ? '' : html)
      },
    },
    [editorKey],
  )

  const editorSurfaceStyle = {
    ...(editorBg ? { backgroundColor: editorBg } : {}),
    ...(textColor ? { color: textColor } : {}),
    ...(placeholderColor
      ? ({ '--idea-placeholder': placeholderColor } as React.CSSProperties)
      : {}),
  }

  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    return whenEditorViewReady(editor, () => {
      onEditorReadyRef.current?.(editor)
    })
  }, [editor, editorKey])

  useEffect(() => {
    if (!editor) return

    return whenEditorCommandReady(editor, (ed) => {
      const next = valueRef.current || ''
      const current = safeGetEditorHtml(ed)
      if (current === null) return
      const emptyCurrent = isEmptyEditorHtml(current)
      const emptyNext = isEmptyEditorHtml(next)
      if (emptyCurrent && emptyNext) return
      if (current !== next) {
        ed.commands.setContent(next || '<p></p>', { emitUpdate: false })
      }
    })
  }, [editor, value, editorKey])

  useEffect(() => {
    if (!editor) return
    return whenEditorViewReady(editor, (dom) => {
      if (textColor) dom.style.color = textColor
      else dom.style.removeProperty('color')
      if (placeholderColor) {
        dom.style.setProperty('--idea-placeholder', placeholderColor)
      } else {
        dom.style.removeProperty('--idea-placeholder')
      }
    })
  }, [editor, textColor, placeholderColor])

  const toolbar = (
    <IdeaDumpRichToolbar
      editor={editor}
      embedded={pinToolbar}
      uploadImage={uploadImage}
      onOpenInsertTable={() => setInsertTableOpen(true)}
    />
  )

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col',
        pinToolbar ? 'h-full min-h-0 w-full flex-1 overflow-hidden' : 'h-full min-h-0 flex-1 overflow-hidden',
        className,
      )}
    >
      {pinToolbar ? (
        <>
          <div className={IDEA_DUMP_COMPOSE_TOOLBAR_CLASS}>{toolbar}</div>
          <div className={IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS} style={editorSurfaceStyle}>
            {editor ? <EditorContent editor={editor} className="idea-dump-editor-root" /> : null}
          </div>
        </>
      ) : (
        <>
          <div
            className="z-10 shrink-0 flex-none border-b border-[#E8EAED] bg-white dark:border-border dark:bg-card"
            style={editorBg ? { backgroundColor: editorBg } : undefined}
          >
            {toolbar}
          </div>
          <div
            className="idea-dump-editor-scroll idea-dump-editor-surface min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
            style={editorSurfaceStyle}
          >
            {editor ? <EditorContent editor={editor} className="idea-dump-editor-root" /> : null}
          </div>
        </>
      )}
      <IdeaDumpImageHoverMenu editor={editor} />
      <IdeaDumpImageResizeOverlay editor={editor} />
      <IdeaDumpTableHoverMenu editor={editor} />
      <IdeaDumpInsertTableDialog
        open={insertTableOpen}
        onOpenChange={setInsertTableOpen}
        onInsert={({ rows, cols, withHeaderRow }) => {
          editor?.chain().focus().insertTable({ rows, cols, withHeaderRow }).run()
        }}
      />
    </div>
  )
}
