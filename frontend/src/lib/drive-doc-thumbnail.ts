let mammothModulePromise: Promise<typeof import('mammoth')> | null = null

const htmlCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

function loadMammoth() {
  mammothModulePromise ??= import('mammoth')
  return mammothModulePromise
}

export function peekDriveDocThumbnail(fileId: string): string | null {
  return htmlCache.get(fileId) ?? null
}

export async function renderDriveDocThumbnail(fileId: string, blobUrl: string): Promise<string> {
  const cached = htmlCache.get(fileId)
  if (cached) return cached

  const pending = inFlight.get(fileId)
  if (pending) return pending

  const task = (async () => {
    const mammoth = await loadMammoth()
    const res = await fetch(blobUrl)
    const buffer = await res.arrayBuffer()
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
    const html = result.value?.trim() || '<p></p>'
    htmlCache.set(fileId, html)
    return html
  })()

  inFlight.set(fileId, task)
  try {
    return await task
  } catch (e) {
    inFlight.delete(fileId)
    throw e
  } finally {
    if (inFlight.get(fileId) === task) inFlight.delete(fileId)
  }
}
