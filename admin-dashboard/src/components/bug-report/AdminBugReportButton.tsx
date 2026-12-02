import { Bug } from 'lucide-react'
import { useEffect, useState } from 'react'
import html2canvas from 'html2canvas'
import { toast } from '@afterlead/ui'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { useAuth } from '@/auth/auth-context'
import { sidebarFadeClass } from '@/components/layout/shell-frame'
import { submitPlatformBugReport } from '@/lib/bug-reports-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function AdminBugReportButton({ collapsed = false }: { collapsed?: boolean }) {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [description, setDescription] = useState('')
  const [sending, setSending] = useState(false)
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
            el instanceof HTMLElement &&
            (el.dataset.bugReportDialog != null || el.dataset.slot === 'dialog-overlay'),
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
      toast.success(t('bugReport.thanks', { ref: result.ref }))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <button
        type="button"
        title={`${t('nav.reportBug')} (⌘⇧B)`}
        onClick={() => setOpen(true)}
        className={cn(
          'flex h-[36px] w-full items-center rounded-[8px] text-[14px] font-semibold leading-[20px] tracking-[-0.01em] text-neutral-100 hover:bg-neutral-800 hover:text-neutral-100 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.75]',
          collapsed ? 'justify-center px-0' : 'gap-2 px-[8px]',
        )}
      >
        <Bug />
        {collapsed ? (
          <span className="sr-only">{t('nav.reportBug')}</span>
        ) : (
          <span className={sidebarFadeClass(false)}>{t('nav.reportBug')}</span>
        )}
      </button>

      <Modal open={open} onOpenChange={(next) => !sending && setOpen(next)}>
        <ModalContent data-bug-report-dialog size="md" overlayClassName="bg-black/40">
          <ModalHeader title={t('nav.reportBug')} onClose={() => !sending && setOpen(false)} />
          <ModalBody>
            <p className="text-[12px] text-neutral-500">{t('bugReport.hint')}</p>
            <div className="mt-3">
              <ModalFieldLabel htmlFor="admin-bug-desc">{t('bugReport.description')}</ModalFieldLabel>
              <textarea
                id="admin-bug-desc"
                className="min-h-[100px] w-full rounded-md border px-3 py-2 text-[13px]"
                placeholder={t('bugReport.placeholder')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('bugReport.cancel')}
            onCancel={() => setOpen(false)}
            confirmLabel={t('bugReport.send')}
            confirmDisabled={!description.trim()}
            confirmLoading={sending}
            onConfirm={() => void send()}
          />
        </ModalContent>
      </Modal>
    </>
  )
}
