import { toast } from '@afterlead/ui'

import { getApiFetchBase } from '@/lib/api-base'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { fetchExpeditionJob, startLotManifestPdfJob } from '@/lib/shipping-lots-api'

/** Async manifest PDF job → download + toast. */
export async function printManifestPdf(token: string, lotId: string, downloadedMessage: string) {
  const started = await startLotManifestPdfJob(token, lotId)
  let status = started.status
  let downloadPath = started.downloadPath
  let error = started.error
  const deadline = Date.now() + 180_000
  while (status !== 'done' && status !== 'failed' && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 400))
    const polled = await fetchExpeditionJob(token, started.jobId)
    status = polled.status
    downloadPath = polled.downloadPath ?? null
    error = polled.error ?? null
  }
  if (status !== 'done' || !downloadPath) {
    throw new Error(error || 'PDF')
  }
  const res = await fetch(`${getApiFetchBase()}${downloadPath}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(downloadedMessage)
  downloadPdfBlob(await res.blob(), `manifeste-${lotId}.pdf`)
  toast.success(downloadedMessage)
}
