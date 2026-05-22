import type { Editor } from '@tiptap/react'

export type IdeaDumpLinkDialogValues = {
  url: string
  text: string
  title: string
  isEditing: boolean
}

/** Normalise une URL saisie (comme Word : ajoute https:// si besoin). */
export function normalizeLinkUrl(raw: string): string {
  const url = raw.trim()
  if (!url) return ''
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(url)) return url
  if (/^www\./i.test(url)) return `https://${url}`
  if (url.includes('@') && !/\s/.test(url)) return `mailto:${url}`
  return `https://${url}`
}

export function readLinkDialogValues(editor: Editor): IdeaDumpLinkDialogValues {
  const isEditing = editor.isActive('link')
  if (isEditing) {
    editor.chain().focus().extendMarkRange('link').run()
  }

  const { from, to, empty } = editor.state.selection
  const attrs = editor.getAttributes('link')

  return {
    url: (attrs.href as string | undefined) ?? '',
    text: empty && !isEditing ? '' : editor.state.doc.textBetween(from, to, ' '),
    title: (attrs.title as string | undefined) ?? '',
    isEditing,
  }
}

export function applyLinkInEditor(
  editor: Editor,
  values: { url: string; text: string; title: string },
): void {
  const href = normalizeLinkUrl(values.url)
  if (!href) return

  const displayText = values.text.trim()
  const title = values.title.trim() || null
  const linkAttrs = { href, ...(title ? { title } : { title: null }) }

  if (editor.isActive('link')) {
    const { from, to } = editor.state.selection
    const currentText = editor.state.doc.textBetween(from, to, ' ')

    if (displayText && displayText !== currentText) {
      editor
        .chain()
        .focus()
        .insertContentAt(
          { from, to },
          {
            type: 'text',
            text: displayText,
            marks: [{ type: 'link', attrs: linkAttrs }],
          },
        )
        .run()
      return
    }

    editor.chain().focus().extendMarkRange('link').setLink(linkAttrs).run()
    return
  }

  const { empty, from, to } = editor.state.selection
  if (!empty) {
    if (displayText && displayText !== editor.state.doc.textBetween(from, to, ' ')) {
      editor
        .chain()
        .focus()
        .insertContentAt(
          { from, to },
          {
            type: 'text',
            text: displayText,
            marks: [{ type: 'link', attrs: linkAttrs }],
          },
        )
        .run()
    } else {
      editor.chain().focus().setLink(linkAttrs).run()
    }
    return
  }

  editor
    .chain()
    .focus()
    .insertContent({
      type: 'text',
      text: displayText || href,
      marks: [{ type: 'link', attrs: linkAttrs }],
    })
    .run()
}

export function removeLinkInEditor(editor: Editor): void {
  if (editor.isActive('link')) {
    editor.chain().focus().extendMarkRange('link').unsetLink().run()
  }
}
