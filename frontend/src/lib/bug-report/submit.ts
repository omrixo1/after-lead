import { apiFetch } from '@/lib/api'

export type BugReportSubmitInput = {
  token: string
  description: string
  context: unknown
  requestIdHint?: string | null
  pageUrl?: string
  pageTitle?: string
  screenshot?: Blob | null
  audio?: Blob | null
  attachments?: File[]
  /** admin console uses /platform/bug-reports */
  endpoint?: '/support/bug-reports' | '/platform/bug-reports'
}

export type BugReportSubmitResult = {
  id: string
  ref: string
  status: string
  createdAt: string
}

export async function submitBugReport(input: BugReportSubmitInput): Promise<BugReportSubmitResult> {
  const form = new FormData()
  form.append('description', input.description)
  form.append('contextJson', JSON.stringify(input.context ?? {}))
  if (input.requestIdHint) form.append('requestIdHint', input.requestIdHint)
  if (input.pageUrl) form.append('pageUrl', input.pageUrl)
  if (input.pageTitle) form.append('pageTitle', input.pageTitle)
  if (input.screenshot) {
    form.append('screenshot', input.screenshot, 'screenshot.png')
  }
  if (input.audio) {
    form.append('audio', input.audio, 'voice.webm')
  }
  for (const file of input.attachments ?? []) {
    form.append('attachments', file, file.name)
  }

  return apiFetch<BugReportSubmitResult>(input.endpoint ?? '/support/bug-reports', {
    method: 'POST',
    token: input.token,
    body: form,
  })
}
