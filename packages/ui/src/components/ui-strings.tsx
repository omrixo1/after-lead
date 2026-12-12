import { createContext, useContext, type ReactNode } from 'react'

/** Translated labels for kit chrome (supplied by the app through UiStringsProvider). */
export type UiStrings = {
  help: string
  moreActions: string
  breadcrumb: string
  columns: string
  resetColumns: string
  emptyColumn: string
  dataTablePagination: string
  dataTablePrev: string
  dataTableNext: string
  dataTableEmptyTitle: string
  dataTableEmptyHint: string
  dataTableDrawerTitle: string
  dataTableSelectAll: string
  dataTableSelectRow: string
}

const DEFAULT_UI_STRINGS: UiStrings = {
  help: 'Help',
  moreActions: 'More actions',
  breadcrumb: 'Breadcrumb',
  columns: 'Columns',
  resetColumns: 'Reset columns',
  emptyColumn: 'empty',
  dataTablePagination: '{from}–{to} of {total}',
  dataTablePrev: 'Previous',
  dataTableNext: 'Next',
  dataTableEmptyTitle: 'No data',
  dataTableEmptyHint: 'Nothing to show right now.',
  dataTableDrawerTitle: 'Detail',
  dataTableSelectAll: 'Select all',
  dataTableSelectRow: 'Select row',
}

const UiStringsContext = createContext<UiStrings>(DEFAULT_UI_STRINGS)

function UiStringsProvider({ value, children }: { value: UiStrings; children: ReactNode }) {
  return <UiStringsContext.Provider value={value}>{children}</UiStringsContext.Provider>
}

function useUiStrings(): UiStrings {
  return useContext(UiStringsContext)
}

export { UiStringsProvider, useUiStrings }
