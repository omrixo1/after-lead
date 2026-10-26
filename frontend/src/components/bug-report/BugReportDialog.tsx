import { Bug, Mic, Trash2, ImagePlus, ChevronDown, Eye } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import html2canvas from 'html2canvas'

import { BugAnnotator } from '@/components/bug-report/BugAnnotator'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/auth/auth-context'
import { collectBugContext } from '@/lib/bug-report/collect-context'
import { submitBugReport } from '@/lib/bug-report/submit'
import { toUserFacingError } from '@/lib/user-error'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const MAX_AUDIO_MS = 120_000
const MAX_EXTRA = 5

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  requestIdHint?: string | null
  prefillsDescription?: string
  sourceApp?: 'app' | 'admin'
  endpoint?: '/support/bug-reports' | '/platform/bug-reports'
  onSuccess?: (ref: string) => void
}

async function captureScreenshot(): Promise<Blob | null> {
  try {
    const canvas = await html2canvas(document.body, {
      useCORS: true,
      allowTaint: true,
      logging: false,
      ignoreElements: (el) => {
        if (!(el instanceof HTMLElement)) return false
        if (el.dataset.private != null || el.classList.contains('data-private')) return true
        if (el.closest('[data-private], .data-private, [data-bug-report-dialog]')) return true
        return false
      },
      onclone: (doc) => {
        doc.querySelectorAll('.auto-blur-pii, [data-private]').forEach((node) => {
          if (node instanceof HTMLElement) {
            node.style.filter = 'blur(8px)'
            node.style.userSelect = 'none'
          }
        })
      },
    })
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
  } catch {
    return null
  }
}

export function BugReportDialog({
  open,
  onOpenChange,
  requestIdHint,
  prefillsDescription,
  sourceApp = 'app',
  endpoint = '/support/bug-reports',
  onSuccess,
}: Props) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const [description, setDescription] = useState('')
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null)
  const [screenshotBlob, setScreenshotBlob] = useState<Blob | null>(null)
  const [extras, setExtras] = useState<File[]>([])
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [recMs, setRecMs] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [annotating, setAnnotating] = useState(false)
  const [techOpen, setTechOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef<number | null>(null)

  const reset = useCallback(() => {
    setDescription(prefillsDescription || '')
    setScreenshotUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setScreenshotBlob(null)
    setExtras([])
    setAudioBlob(null)
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setRecording(false)
    setRecMs(0)
    setLevels([])
    setPreviewOpen(false)
    setAnnotating(false)
    setTechOpen(false)
    setSending(false)
    setError(null)
  }, [prefillsDescription])

  useEffect(() => {
    if (!open) return
    reset()
    let cancelled = false
    void (async () => {
      const blob = await captureScreenshot()
      if (cancelled || !blob) return
      setScreenshotBlob(blob)
      setScreenshotUrl(URL.createObjectURL(blob))
    })()
    return () => {
      cancelled = true
    }
  }, [open, reset])

  useEffect(() => {
    if (open && prefillsDescription) setDescription(prefillsDescription)
  }, [open, prefillsDescription])

  const stopWaveform = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    analyserRef.current = null
  }

  const stopRecording = useCallback(() => {
    mediaRef.current?.stop()
    mediaRef.current = null
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    stopWaveform()
    setRecording(false)
  }, [])

  useEffect(() => () => stopRecording(), [stopRecording])

  const startRecording = async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const ctx = new AudioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      source.connect(analyser)
      analyserRef.current = analyser
      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        analyser.getByteFrequencyData(data)
        const avg = Array.from(data).reduce((a, b) => a + b, 0) / data.length
        setLevels((prev) => [...prev.slice(-36), avg / 255])
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)

      const rec = new MediaRecorder(stream)
      chunksRef.current = []
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data)
      }
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop())
        void ctx.close()
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' })
        setAudioBlob(blob)
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev)
          return URL.createObjectURL(blob)
        })
      }
      mediaRef.current = rec
      rec.start()
      setRecording(true)
      setRecMs(0)
      const started = Date.now()
      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - started
        setRecMs(elapsed)
        if (elapsed >= MAX_AUDIO_MS) stopRecording()
      }, 200)
    } catch {
      setError(t('bugReport.micDenied'))
    }
  }

  const contextPreview = collectBugContext(user, sourceApp)

  const onSend = async () => {
    if (!token) return
    const text = description.trim()
    if (!text) {
      setError(t('bugReport.descriptionRequired'))
      return
    }
    setSending(true)
    setError(null)
    try {
      const result = await submitBugReport({
        token,
        description: text,
        context: contextPreview,
        requestIdHint: requestIdHint || null,
        pageUrl: contextPreview.url,
        pageTitle: contextPreview.pageTitle,
        screenshot: screenshotBlob,
        audio: audioBlob,
        attachments: extras,
        endpoint,
      })
      onOpenChange(false)
      onSuccess?.(result.ref)
    } catch (err) {
      setError(toUserFacingError(err).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          data-bug-report-dialog
          className="max-h-[90vh] gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <DialogHeader className="border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
            <DialogTitle className="flex items-center gap-2 text-[15px]">
              <Bug className="size-4" />
              {t('bugReport.title')}
            </DialogTitle>
            <DialogDescription className="text-[12px]">{t('bugReport.subtitle')}</DialogDescription>
          </DialogHeader>

          <div className="max-h-[min(70vh,560px)] space-y-4 overflow-y-auto px-5 py-4">
            {annotating && screenshotUrl ? (
              <BugAnnotator
                imageUrl={screenshotUrl}
                onCancel={() => setAnnotating(false)}
                onSave={(blob) => {
                  setScreenshotBlob(blob)
                  setScreenshotUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev)
                    return URL.createObjectURL(blob)
                  })
                  setAnnotating(false)
                }}
              />
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
                    {t('bugReport.descriptionLabel')}
                  </label>
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('bugReport.descriptionPlaceholder')}
                    rows={4}
                    className="resize-none text-[13px]"
                    required
                  />
                </div>

                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
                    {t('bugReport.screenshot')}
                  </p>
                  {screenshotUrl ? (
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        className="overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700"
                        onClick={() => setPreviewOpen(true)}
                        title={t('bugReport.preview')}
                      >
                        <img src={screenshotUrl} alt="" className="h-20 w-32 object-cover object-top" />
                      </button>
                      <div className="flex flex-col gap-1">
                        <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewOpen(true)}>
                          <Eye className="size-3.5" />
                          {t('bugReport.preview')}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setAnnotating(true)}>
                          {t('bugReport.annotate')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            void captureScreenshot().then((blob) => {
                              if (!blob) return
                              setScreenshotBlob(blob)
                              setScreenshotUrl((prev) => {
                                if (prev) URL.revokeObjectURL(prev)
                                return URL.createObjectURL(blob)
                              })
                            })
                          }}
                        >
                          {t('bugReport.retake')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => {
                            setScreenshotBlob(null)
                            setScreenshotUrl((prev) => {
                              if (prev) URL.revokeObjectURL(prev)
                              return null
                            })
                          }}
                        >
                          <Trash2 className="size-3.5" />
                          {t('bugReport.remove')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[12px] text-neutral-500">{t('bugReport.screenshotEmpty')}</p>
                  )}
                </div>

                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
                    {t('bugReport.attachments')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-neutral-300 px-2.5 py-1.5 text-[12px] dark:border-neutral-600">
                      <ImagePlus className="size-3.5" />
                      {t('bugReport.addImages')}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        multiple
                        className="sr-only"
                        onChange={(e) => {
                          const files = Array.from(e.target.files ?? [])
                          setExtras((prev) => [...prev, ...files].slice(0, MAX_EXTRA))
                          e.target.value = ''
                        }}
                      />
                    </label>
                    {extras.map((f, i) => (
                      <span
                        key={`${f.name}-${i}`}
                        className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-1 text-[11px] dark:bg-neutral-800"
                      >
                        {f.name.slice(0, 18)}
                        <button
                          type="button"
                          onClick={() => setExtras((prev) => prev.filter((_, j) => j !== i))}
                          aria-label={t('bugReport.remove')}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
                    {t('bugReport.voice')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {!recording && !audioUrl ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => void startRecording()}>
                        <Mic className="size-3.5" />
                        {t('bugReport.record')}
                      </Button>
                    ) : null}
                    {recording ? (
                      <>
                        <Button type="button" size="sm" variant="destructive" onClick={stopRecording}>
                          {t('bugReport.stop')}
                        </Button>
                        <span className="text-[11px] tabular-nums text-neutral-500">
                          {Math.floor(recMs / 1000)}s / 120s
                        </span>
                        <div className="flex h-6 items-end gap-0.5">
                          {levels.map((l, i) => (
                            <span
                              key={i}
                              className="w-1 rounded-sm bg-teal-500"
                              style={{ height: `${Math.max(2, l * 24)}px` }}
                            />
                          ))}
                        </div>
                      </>
                    ) : null}
                    {audioUrl ? (
                      <>
                        <audio controls src={audioUrl} className="h-8 max-w-[220px]" />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => {
                            setAudioBlob(null)
                            setAudioUrl((prev) => {
                              if (prev) URL.revokeObjectURL(prev)
                              return null
                            })
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    className="flex w-full items-center gap-1 text-[12px] font-medium text-neutral-600 dark:text-neutral-400"
                    onClick={() => setTechOpen((v) => !v)}
                  >
                    <ChevronDown className={cn('size-3.5 transition', techOpen && 'rotate-180')} />
                    {t('bugReport.techInfo')}
                  </button>
                  {techOpen ? (
                    <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-neutral-50 p-2 text-[10px] leading-relaxed text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400">
                      {JSON.stringify(
                        {
                          ...contextPreview,
                          requestIdHint: requestIdHint || undefined,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  ) : null}
                </div>

                {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
              </>
            )}
          </div>

          {!annotating ? (
            <DialogFooter className="border-t border-neutral-200 px-5 py-3 dark:border-neutral-800">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
                {t('bugReport.cancel')}
              </Button>
              <Button type="button" onClick={() => void onSend()} disabled={sending || !description.trim()}>
                {sending ? t('bugReport.sending') : t('bugReport.send')}
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-3xl p-2" data-bug-report-dialog>
          {screenshotUrl ? (
            <img src={screenshotUrl} alt="" className="max-h-[80vh] w-full object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
