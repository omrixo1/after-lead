import { useCallback } from 'react'
import { toast as toastApi } from '@afterlead/ui'

import { cn } from '@/lib/utils'

export const px = {
 page: 'flex h-full min-h-0 flex-col overflow-hidden px-4 py-4 sm:px-6',
 title: 'text-chart-value leading-7 text-neutral-900 dark:text-neutral-50',
 pageDesc: 'mt-1 max-w-2xl text-body-md text-ink-secondary text-ink-disabled',
 kpiCard:
 'rounded-xl border border-surface-border bg-surface-2 shadow-card px-4 py-3.5',
 kpiLabel: 'text-kpi-label text-ink-secondary text-ink-disabled',
 kpiValue: 'mt-1 text-display-sm leading-7 tabular-nums text-ink text-ink-disabled',
 card: 'rounded-xl border border-surface-border bg-surface-2 shadow-card',
 input:
 'h-9 w-full rounded-lg border border-default bg-surface px-3 text-body-md text-ink outline-none placeholder:text-ink-disabled focus:border-default focus:ring-2 focus:ring-default/15 disabled:cursor-not-allowed disabled:opacity-50 border-default bg-surface-0 text-ink-disabled focus:border-default dark:focus:ring-white/20',
 select:
 'h-9 rounded-lg border border-default bg-surface px-2.5 text-body-md text-ink outline-none focus:border-default border-default bg-surface-0 text-ink-disabled focus:border-default',
 label: 'mb-1.5 block text-th text-ink text-ink-disabled',
 th: 'px-3 py-2.5 text-start text-body-xs uppercase tracking-wide text-ink-secondary text-ink-disabled',
 td: 'px-3 py-2.5 text-body-md text-ink text-ink-disabled',
 row: 'border-t border-subtle border-default',
} as const

export function useProductsToast() {
 const showSuccess = useCallback((message: string) => {
 toastApi.success(message)
 }, [])
 const showError = useCallback((message: string) => {
 toastApi.error(message)
 }, [])
 const dismiss = useCallback(() => {
 toastApi.clear()
 }, [])
 return {
 toast: null as { message: string; tone: 'success' | 'error' } | null,
 showSuccess,
 showError,
 dismiss,
 }
}

export function fmtDate(iso: string | null | undefined, locale: string): string {
 if (!iso) return '—'
 const d = new Date(iso)
 if (Number.isNaN(d.getTime())) return '—'
 return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
}

export { cn }
