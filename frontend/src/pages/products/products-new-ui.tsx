import { useEffect, type ReactNode } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { AnimatedToast, Button } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { px } from '@/pages/products/products-shared'

export function ProductsPageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className={px.title}>{title}</h1>
        {description ? <p className={px.pageDesc}>{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  )
}

export function ProductsKpis({
  items,
}: {
  items: Array<{
    key: string
    label: string
    value: ReactNode
    tone?: 'neutral' | 'amber' | 'red' | 'green'
    onClick?: () => void
  }>
}) {
  return (
    <div className="mb-4 grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
      {items.map((it) => {
        const inner = (
          <>
            <div className={px.kpiLabel}>{it.label}</div>
            <div
              className={cn(
                px.kpiValue,
                it.tone === 'amber' && 'text-amber-600 dark:text-amber-300',
                it.tone === 'red' && 'text-red-600 dark:text-red-300',
                it.tone === 'green' && 'text-emerald-600 dark:text-emerald-300',
              )}
            >
              {it.value}
            </div>
          </>
        )
        return it.onClick ? (
          <Button
            key={it.key}
            type="button"
            variant="ghost"
            onClick={it.onClick}
            className={cn(
              px.kpiCard,
              'h-auto justify-start text-start font-normal transition hover:border-neutral-300 dark:hover:border-neutral-600',
            )}
          >
            <span>{inner}</span>
          </Button>
        ) : (
          <div key={it.key} className={px.kpiCard}>
            {inner}
          </div>
        )
      })}
    </div>
  )
}

export function ProductsToast({
  toast,
  onDismiss,
}: {
  toast: { message: string; tone: 'success' | 'error' } | null
  onDismiss: () => void
}) {
  const { t } = useI18n()
  const message = toast?.message ?? ''
  const tone = toast?.tone ?? 'success'
  useEffect(() => {
    if (!message) return
    const id = window.setTimeout(onDismiss, 3400)
    return () => window.clearTimeout(id)
  }, [message, onDismiss])

  return (
    <AnimatedToast
      toastKey={message || null}
      onDismiss={onDismiss}
      className={cn(
        'fixed top-16 right-6 z-[70] flex max-w-sm items-start gap-2 rounded-lg border px-3.5 py-2.5 text-[13px] shadow-lg',
        tone === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/90 dark:text-emerald-100'
          : 'border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/90 dark:text-red-100',
      )}
    >
      <span role="status" className="flex min-w-0 items-start gap-2">
        {tone === 'success' ? (
          <Check className="mt-0.5 size-4 shrink-0" />
        ) : (
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        )}
        <span className="min-w-0">{message}</span>
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onDismiss}
        aria-label={t('common.close')}
        className="h-6 px-1.5"
      >
        ×
      </Button>
    </AnimatedToast>
  )
}

export function ProductsEmpty({ message }: { message: string }) {
  return (
    <div
      className={cn(
        px.card,
        'px-4 py-10 text-center text-[13px] text-neutral-500 dark:text-neutral-400',
      )}
    >
      {message}
    </div>
  )
}
