import { useCallback } from 'react'
import { toast as toastApi } from '@afterlead/ui'

import { cn } from '@/lib/utils'

export const px = {
  page: 'flex h-full min-h-0 flex-col overflow-hidden px-4 py-4 sm:px-6',
  title: 'text-chart-value leading-7 text-neutral-900 dark:text-neutral-50',
  pageDesc: 'mt-1 max-w-2xl text-body-md text-neutral-500 dark:text-neutral-400',
  kpiCard:
    'rounded-xl border border-surface-border bg-surface-2 shadow-card px-4 py-3.5',
  kpiLabel: 'text-kpi-label text-neutral-500 dark:text-neutral-400',
  kpiValue: 'mt-1 text-display-sm leading-7 tabular-nums text-neutral-900 dark:text-neutral-50',
  card: 'rounded-xl border border-surface-border bg-surface-2 shadow-card',
  input:
    'h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-body-md text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-400 dark:focus:ring-white/20',
  select:
    'h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-body-md text-neutral-900 outline-none focus:border-neutral-500 dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-400',
  label: 'mb-1.5 block text-th text-neutral-600 dark:text-neutral-300',
  th: 'px-3 py-2.5 text-start text-body-xs uppercase tracking-wide text-neutral-500 dark:text-neutral-400',
  td: 'px-3 py-2.5 text-body-md text-neutral-800 dark:text-neutral-100',
  row: 'border-t border-neutral-100 dark:border-neutral-800',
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
