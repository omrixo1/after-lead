import type { Editor } from '@tiptap/react'

export function findImagePos(editor: Editor, img: HTMLImageElement): number | null {
  try {
    const pos = editor.view.posAtDOM(img, 0)
    const node = editor.state.doc.nodeAt(pos)
    if (node?.type.name === 'image') return pos
  } catch {
    return null
  }
  return null
}

export function focusImageNode(editor: Editor, img: HTMLImageElement): boolean {
  const pos = findImagePos(editor, img)
  if (pos == null) return false
  editor.chain().focus().setNodeSelection(pos).run()
  return true
}

export function deleteImageElement(editor: Editor, img: HTMLImageElement): boolean {
  const pos = findImagePos(editor, img)
  if (pos == null) return false
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return false
  return editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run()
}
