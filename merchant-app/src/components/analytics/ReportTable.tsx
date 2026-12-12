// i18n-ignore-file — types-only Omit keys; copy goes through t() below.
import type { ReactNode } from 'react'

import {
  DataTable,
  type DataTableColumn,
  type DataTableProps,
} from '@/components/ui/data-table'
import { useI18n } from '@/lib/i18n'

/** @deprecated Prefer DataTableColumn — kept for analytics call sites. */
export type ReportColumn<T> = DataTableColumn<T>

type ReportOmit =
  | 'variant'
  | 'rankOf'
  | 'shareOf'
  | 'selection'
  | 'loading'
  | 'shortFillHint'

export type ReportTableProps<T> = Omit<DataTableProps<T>, ReportOmit> & {
  drawerFields?: Array<{ label: string; value: (row: T) => ReactNode }>
  drawerTitle?: (row: T) => string
  emptyTitle?: string
  emptyHint?: string
  className?: string
  'aria-label'?: string
}

/**
 * Thin analytics wrapper over DataTable (same IndexTable chrome).
 * Prefer DataTable directly for new call sites (Top variant, selection).
 */
export function ReportTable<T>({ emptyTitle, emptyHint, ...props }: ReportTableProps<T>) {
  const { t } = useI18n()
  return (
    <DataTable
      {...props}
      emptyTitle={emptyTitle ?? t('analyticsUi.empty.title')}
      emptyHint={emptyHint ?? t('analyticsUi.empty.hint')}
    />
  )
}
