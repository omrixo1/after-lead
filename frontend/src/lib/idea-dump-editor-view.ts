import type { Editor } from '@tiptap/react'

/** DOM ProseMirror — null si l’éditeur n’est pas encore monté ou détruit. */
export function getEditorViewDom(editor: Editor | null | undefined): HTMLElement | null {
  if (!editor || editor.isDestroyed) return null
  try {
    const { dom } = editor.view
    return dom instanceof HTMLElement ? dom : null
  } catch {
    return null
  }
}

export function isEditorCommandReady(editor: Editor | null | undefined): boolean {
  if (!editor || editor.isDestroyed) return false
  return getEditorViewDom(editor) != null
}

/** HTML courant — null si l’éditeur n’est pas prêt. */
export function safeGetEditorHtml(editor: Editor | null | undefined): string | null {
  if (!isEditorCommandReady(editor)) return null
  try {
    return editor!.getHTML()
  } catch {
    return null
  }
}

/** Exécute `fn` quand l’éditeur accepte les commandes (getHTML / setContent). */
export function whenEditorCommandReady(
  editor: Editor | null | undefined,
  fn: (editor: Editor) => void | (() => void),
): () => void {
  if (!editor) return () => {}

  let disposed = false
  let cleanup: void | (() => void)
  let raf = 0
  let attempts = 0

  const run = () => {
    if (disposed || !editor || editor.isDestroyed) return
    if (!isEditorCommandReady(editor)) {
      if (attempts < 60) {
        attempts += 1
        raf = requestAnimationFrame(run)
      }
      return
    }
    try {
      cleanup = fn(editor)
    } catch {
      if (attempts < 60) {
        attempts += 1
        raf = requestAnimationFrame(run)
      }
    }
  }

  const onCreate = () => {
    attempts = 0
    run()
  }

  run()
  editor.on('create', onCreate)

  return () => {
    disposed = true
    cancelAnimationFrame(raf)
    if (!editor.isDestroyed) editor.off('create', onCreate)
    cleanup?.()
  }
}

/** Exécute `fn` quand la vue est disponible (après montage EditorContent). */
export function whenEditorViewReady(
  editor: Editor | null | undefined,
  fn: (root: HTMLElement) => void | (() => void),
): () => void {
  if (!editor) return () => {}

  let disposed = false
  let cleanup: void | (() => void)
  let raf = 0
  let attempts = 0

  const run = () => {
    if (disposed) return
    const root = getEditorViewDom(editor)
    if (root) {
      cleanup = fn(root)
      return
    }
    if (attempts < 60) {
      attempts += 1
      raf = requestAnimationFrame(run)
    }
  }

  const onCreate = () => run()
  run()
  editor.on('create', onCreate)

  return () => {
    disposed = true
    cancelAnimationFrame(raf)
    editor.off('create', onCreate)
    cleanup?.()
  }
}
