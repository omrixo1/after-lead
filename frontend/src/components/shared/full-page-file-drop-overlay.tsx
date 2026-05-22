import { createPortal } from 'react-dom'
import { FileUp, Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'

type FullPageFileDropOverlayProps = {
  open: boolean
  title: string
  hint: string
  loading?: boolean
  loadingDetail?: string | null
  variant?: 'drive' | 'notes'
}

export function FullPageFileDropOverlay({
  open,
  title,
  hint,
  loading,
  loadingDetail,
  variant = 'drive',
}: FullPageFileDropOverlayProps) {
  if (!open) return null

  const accent =
    variant === 'drive'
      ? {
          ring: 'border-indigo-400/70',
          panel: 'border-indigo-300/50 bg-indigo-50/95 dark:border-indigo-500/40 dark:bg-indigo-950/90',
          icon: 'text-indigo-600 dark:text-indigo-300',
          title: 'text-indigo-950 dark:text-indigo-50',
          hint: 'text-indigo-800/75 dark:text-indigo-200/70',
          veil: 'bg-indigo-950/20 dark:bg-indigo-950/40',
        }
      : {
          ring: 'border-[#6B8FC7]/70',
          panel: 'border-[#6B8FC7]/40 bg-white/95 dark:border-primary/40 dark:bg-card/95',
          icon: 'text-[#6B8FC7] dark:text-primary',
          title: 'text-[#121212] dark:text-foreground',
          hint: 'text-[#6B7280] dark:text-muted-foreground',
          veil: 'bg-[#0f172a]/15 dark:bg-background/50',
        }

  return createPortal(
    <div
      className={cn(
        'pointer-events-none fixed inset-0 z-[200] flex items-center justify-center p-4 sm:p-8',
        'backdrop-blur-[3px]',
        accent.veil,
      )}
      aria-live="polite"
      role="status"
    >
      <div
        className={cn(
          'flex w-full max-w-lg flex-col items-center gap-4 rounded-2xl border-2 border-dashed px-8 py-10 text-center shadow-2xl',
          accent.panel,
          accent.ring,
        )}
      >
        {loading ? (
          <>
            <Loader2 className={cn('size-12 animate-spin', accent.icon)} aria-hidden />
            <p className={cn('text-base font-semibold', accent.title)}>{title}</p>
            {loadingDetail ? (
              <p className={cn('max-w-md truncate text-xs', accent.hint)}>{loadingDetail}</p>
            ) : null}
          </>
        ) : (
          <>
            <FileUp className={cn('size-12', accent.icon)} strokeWidth={1.5} aria-hidden />
            <p className={cn('text-base font-semibold', accent.title)}>{title}</p>
            <p className={cn('max-w-sm text-sm leading-relaxed', accent.hint)}>{hint}</p>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
