import type { SetImageOptions } from '@tiptap/extension-image'
import Image from '@tiptap/extension-image'
import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'

import { IdeaDumpEditorImageView } from '@/components/idea-dump/idea-dump-editor-image-view'

function parseImageDimension(value: string | null): number | null {
  if (!value) return null
  const n = parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

export const IdeaDumpImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => {
          const el = element as HTMLElement
          return (
            parseImageDimension(el.getAttribute('width')) ??
            parseImageDimension(el.style.width)
          )
        },
        renderHTML: (attributes) => {
          if (!attributes.width) return {}
          return { width: attributes.width }
        },
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const el = element as HTMLElement
          return (
            parseImageDimension(el.getAttribute('height')) ??
            parseImageDimension(el.style.height)
          )
        },
        renderHTML: (attributes) => {
          if (!attributes.height) return {}
          return { height: attributes.height }
        },
      },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(IdeaDumpEditorImageView)
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () => deleteImageAdjacent(this.editor, 'backward'),
      Delete: () => deleteImageAdjacent(this.editor, 'forward'),
    }
  },

  addCommands() {
    return {
      setImage:
        (options: SetImageOptions) =>
        ({ chain }) => {
          return chain()
            .insertContent([
              {
                type: this.name,
                attrs: options,
              },
              { type: 'paragraph' },
            ])
            .focus('end')
            .run()
        },
    }
  },
})

function deleteImageAdjacent(editor: Editor, direction: 'backward' | 'forward'): boolean {
  const { state } = editor
  const { selection } = state

  if (selection instanceof NodeSelection && selection.node.type.name === 'image') {
    return editor.commands.deleteSelection()
  }

  if (!selection.empty) {
    return editor.commands.deleteSelection()
  }

  const $pos = selection.$from

  if (direction === 'backward') {
    const nodeBefore = $pos.nodeBefore
    if (nodeBefore?.type.name === 'image') {
      return editor
        .chain()
        .focus()
        .deleteRange({ from: $pos.pos - nodeBefore.nodeSize, to: $pos.pos })
        .run()
    }
  } else {
    const nodeAfter = $pos.nodeAfter
    if (nodeAfter?.type.name === 'image') {
      return editor
        .chain()
        .focus()
        .deleteRange({ from: $pos.pos, to: $pos.pos + nodeAfter.nodeSize })
        .run()
    }
  }

  return false
}
