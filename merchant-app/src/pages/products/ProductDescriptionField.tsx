import { useEffect } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { looksLikeHtml, sanitizeProductHtml } from '@/lib/sanitize-html'
import { cn } from '@/lib/utils'
import { dt } from '@/components/data-table'

/** Shopify HTML as formatted text; edit in a rich-text field — never raw tags. */
export function ProductDescriptionField({
  value,
  disabled,
  onSave,
}: {
  value: string
  disabled?: boolean
  onSave: (html: string) => void
}) {
  const { t } = useI18n()
  const html = looksLikeHtml(value) ? sanitizeProductHtml(value) : value ? `<p>${value.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>` : ''
  const editor = useEditor({
    extensions: [StarterKit],
    content: html,
    editable: !disabled,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'min-h-[88px] w-full rounded-lg border border-neutral-200 px-3 py-2 text-body-md outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]',
      },
    },
    onBlur: ({ editor: ed }) => {
      const next = sanitizeProductHtml(ed.getHTML())
      const prev = looksLikeHtml(value) ? sanitizeProductHtml(value) : value
      if (next === prev || (ed.getText().trim() === '' && !String(value ?? '').trim())) return
      onSave(next)
    },
  })

  useEffect(() => {
    if (!editor) return
    const current = sanitizeProductHtml(editor.getHTML())
    if (current !== html) editor.commands.setContent(html || '', { emitUpdate: false })
    editor.setEditable(!disabled)
  }, [editor, html, disabled])

  return (
    <div>
      <span className={cn('text-label-sm font-medium', dt.secondary)}>{t('productsUi.detail.description')}</span>
      {!disabled && editor ? (
        <div className="mt-1 mb-1 flex flex-wrap gap-1">
          <Button
            type="button"
            size="sm"
            variant={editor.isActive('bold') ? 'default' : 'outline'}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            {t('productsUi.detail.desc.bold')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={editor.isActive('italic') ? 'default' : 'outline'}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            {t('productsUi.detail.desc.italic')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={editor.isActive('bulletList') ? 'default' : 'outline'}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            {t('productsUi.detail.desc.list')}
          </Button>
        </div>
      ) : null}
      <EditorContent editor={editor} className="mt-1" />
    </div>
  )
}
