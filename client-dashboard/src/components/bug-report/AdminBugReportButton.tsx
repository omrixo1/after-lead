import { Bug } from 'lucide-react'
import { useEffect, useState } from 'react'
import html2canvas from 'html2canvas'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/auth/auth-context'
import { submitPlatformBugReport } from '@/lib/bug-reports-api'

export function AdminBugReportButton() {
  const { token, user } = useAuth()
  const [open, setOpen] = useState(false)
  const [description, setDescription] = useState('')
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  const send = async () => {
    if (!token || !description.trim()) return
    setSending(true)
    setError(null)
    try {
      let screenshot: Blob | null = null
      try {
        const canvas = await html2canvas(document.body, {
          logging: false,
          ignoreElements: (el) =>
            el instanceof HTMLElement && el.dataset.bugReportDialog != null,
        })
        screenshot = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
      } catch {
        screenshot = null
      }
      const result = await submitPlatformBugReport(token, {
        description: description.trim(),
        context: {
          url: window.location.href,
          route: window.location.pathname,
          pageTitle: document.title,
          userId: user?.id,
          userRole: user?.platformRole,
          timestamp: new Date().toISOString(),
          sourceApp: 'admin',
          screenWidth: window.screen.width,
          screenHeight: window.screen.height,
          language: navigator.language,
        },
        pageUrl: window.location.href,
        pageTitle: document.title,
        screenshot,
      })
      setOpen(false)
      setDescription('')
      setToast(`Merci ! Notre équipe a reçu votre signalement (Réf. ${result.ref})`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <button
        type="button"
        title="Signaler un bug (⌘⇧B)"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-teal-100/85 hover:bg-white/10 hover:text-white"
      >
        <Bug className="size-4 opacity-90" />
        <span>Signaler un bug</span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          data-bug-report-dialog
        >
          <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl dark:bg-neutral-900">
            <h2 className="text-[15px] font-semibold">Signaler un bug</h2>
            <p className="mt-1 text-[12px] text-neutral-500">
              Décrivez le problème — une capture est jointe automatiquement.
            </p>
            <textarea
              className="mt-3 min-h-[100px] w-full rounded-md border px-3 py-2 text-[13px]"
              placeholder="Décrivez le problème ou ce que vous essayiez de faire…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={sending}>
                Annuler
              </Button>
              <Button type="button" onClick={() => void send()} disabled={sending || !description.trim()}>
                {sending ? 'Envoi…' : 'Envoyer'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="fixed bottom-4 left-1/2 z-[80] -translate-x-1/2 rounded-lg border bg-white px-4 py-2 text-[13px] shadow-lg">
          {toast}
        </div>
      ) : null}
    </>
  )
}
