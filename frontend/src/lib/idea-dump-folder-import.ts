import { importIdeaDumpDocument } from '@/lib/idea-dump-document-import'
import { joinNoteBody } from '@/lib/idea-dump-html'
import type { IdeaNoteColor, IdeaNoteDraft } from '@/lib/idea-dump-storage'

const IMPORT_CONCURRENCY = 2

export type IdeaDumpFolderImportProgress = {
  done: number
  total: number
  fileName: string
}

export type IdeaDumpFolderImportItemResult = {
  fileName: string
  noteId?: string
  error?: string
}

export type IdeaDumpFolderImportResult = {
  succeeded: IdeaDumpFolderImportItemResult[]
  failed: IdeaDumpFolderImportItemResult[]
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!items.length) return []
  const results = new Array<R>(items.length)
  let nextIndex = 0

  async function runWorker() {
    for (;;) {
      const index = nextIndex
      nextIndex += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  }

  const workers = Math.min(concurrency, items.length)
  await Promise.all(Array.from({ length: workers }, () => runWorker()))
  return results
}

export async function importIdeaDumpDocumentsToFolder(options: {
  files: File[]
  folderId: string
  color: IdeaNoteColor
  saveNote: (draft: IdeaNoteDraft) => Promise<string | undefined>
  onProgress?: (progress: IdeaDumpFolderImportProgress) => void
}): Promise<IdeaDumpFolderImportResult> {
  const { files, folderId, color, saveNote, onProgress } = options
  const total = files.length
  let done = 0

  const results = await runPool(files, IMPORT_CONCURRENCY, async (file) => {
    onProgress?.({ done, total, fileName: file.name })
    try {
      const doc = await importIdeaDumpDocument(file)
      const body = joinNoteBody(doc.title, doc.html).trim()
      if (!body) {
        throw new Error('Document vide')
      }
      const noteId = await saveNote({
        body,
        color,
        folderId,
        reminderAt: null,
      })
      if (!noteId) {
        throw new Error('Enregistrement impossible')
      }
      done += 1
      onProgress?.({ done, total, fileName: file.name })
      return { fileName: file.name, noteId } satisfies IdeaDumpFolderImportItemResult
    } catch (e) {
      done += 1
      onProgress?.({ done, total, fileName: file.name })
      const message = e instanceof Error ? e.message : 'Import impossible'
      return { fileName: file.name, error: message } satisfies IdeaDumpFolderImportItemResult
    }
  })

  const succeeded: IdeaDumpFolderImportItemResult[] = []
  const failed: IdeaDumpFolderImportItemResult[] = []
  for (const r of results) {
    if (r.error) failed.push(r)
    else succeeded.push(r)
  }
  return { succeeded, failed }
}
