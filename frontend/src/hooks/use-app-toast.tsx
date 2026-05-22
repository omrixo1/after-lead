import { useCallback, useEffect, useState } from 'react'

export type AppToastVariant = 'success' | 'error'

type ToastState = {
  message: string
  variant: AppToastVariant
} | null

export function useAppToast(durationMs = 4000) {
  const [toast, setToast] = useState<ToastState>(null)

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), durationMs)
    return () => window.clearTimeout(t)
  }, [toast, durationMs])

  const show = useCallback((message: string, variant: AppToastVariant) => {
    setToast({ message, variant })
  }, [])

  const showSuccess = useCallback((message: string) => show(message, 'success'), [show])
  const showError = useCallback((message: string) => show(message, 'error'), [show])
  const dismiss = useCallback(() => setToast(null), [])

  return { toast, showSuccess, showError, dismiss }
}

export function AppToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastState
  onDismiss: () => void
}) {
  if (!toast) return null
  const isError = toast.variant === 'error'
  return (
    <div
      role="status"
      className={
        isError
          ? 'fixed bottom-4 right-4 z-[100] max-w-sm rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-100'
          : 'fixed bottom-4 right-4 z-[100] max-w-sm rounded-lg border border-[#86EFAC] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534] shadow-lg dark:border-[#166534] dark:bg-[#14532D]/90 dark:text-[#86EFAC]'
      }
    >
      <div className="flex items-start justify-between gap-3">
        <p>{toast.message}</p>
        <button
          type="button"
          className="shrink-0 text-xs font-medium opacity-70 hover:opacity-100"
          onClick={onDismiss}
        >
          Fermer
        </button>
      </div>
    </div>
  )
}
