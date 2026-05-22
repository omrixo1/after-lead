import type { Editor } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'

export function findTablePos(editor: Editor, table: HTMLTableElement): number | null {
  try {
    const pos = editor.view.posAtDOM(table, 0)
    const $pos = editor.state.doc.resolve(pos)
    for (let d = $pos.depth; d > 0; d -= 1) {
      if ($pos.node(d).type.name === 'table') {
        return $pos.before(d)
      }
    }
  } catch {
    return null
  }
  return null
}

export function focusTableCell(editor: Editor, table: HTMLTableElement): boolean {
  const tablePos = findTablePos(editor, table)
  if (tablePos == null) return false
  editor.chain().focus().setTextSelection(tablePos + 1).run()
  return true
}

export function selectTableNode(editor: Editor, table: HTMLTableElement): boolean {
  const tablePos = findTablePos(editor, table)
  if (tablePos == null) return false
  const { state, view } = editor
  const node = state.doc.nodeAt(tablePos)
  if (!node || node.type.name !== 'table') return false
  const tr = state.tr.setSelection(NodeSelection.create(state.doc, tablePos))
  view.dispatch(tr)
  editor.commands.focus()
  return true
}

export function runTableCommand(
  editor: Editor,
  table: HTMLTableElement,
  run: () => boolean,
): void {
  focusTableCell(editor, table)
  run()
}
