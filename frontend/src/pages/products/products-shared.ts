import { useCallback } from 'react'
import { toast as toastApi } from '@afterlead/ui'

import { cn } from '@/lib/utils'

export const px = {
  page: 'flex h-full min-h-0 flex-col overflow-hidden px-4 py-4 sm:px-6',
  title: 'text-[20px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50',
  pageDesc: 'mt-1 max-w-2xl text-[13px] leading-5 text-neutral-500 dark:text-neutral-400',
  kpiCard:
    'rounded-xl border border-neutral-200 bg-white px-4 py-3.5 dark:border-neutral-700 dark:bg-neutral-900',
  kpiLabel: 'text-[12px] font-medium text-neutral-500 dark:text-neutral-400',
  kpiValue: 'mt-1 text-[22px] font-semibold leading-7 tabular-nums text-neutral-900 dark:text-neutral-50',
  card: 'rounded-xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900',
  input:
    'h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-[13px] text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-400 dark:focus:ring-white/20',
  select:
    'h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-[13px] text-neutral-900 outline-none focus:border-neutral-500 dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-400',
  label: 'mb-1.5 block text-[12px] font-medium text-neutral-600 dark:text-neutral-300',
  th: 'px-3 py-2.5 text-start text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400',
  td: 'px-3 py-2.5 text-[13px] text-neutral-800 dark:text-neutral-100',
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
