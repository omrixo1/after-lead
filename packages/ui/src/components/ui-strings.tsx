import { createContext, useContext, type ReactNode } from 'react'

/** Translated labels for kit chrome (supplied by the app through UiStringsProvider). */
export type UiStrings = {
  help: string
  moreActions: string
  breadcrumb: string
  columns: string
  resetColumns: string
  emptyColumn: string
}

const DEFAULT_UI_STRINGS: UiStrings = {
  help: 'Help',
  moreActions: 'More actions',
  breadcrumb: 'Breadcrumb',
  columns: 'Columns',
  resetColumns: 'Reset columns',
  emptyColumn: 'empty',
}

const UiStringsContext = createContext<UiStrings>(DEFAULT_UI_STRINGS)

function UiStringsProvider({ value, children }: { value: UiStrings; children: ReactNode }) {
  return <UiStringsContext.Provider value={value}>{children}</UiStringsContext.Provider>
}

function useUiStrings(): UiStrings {
  return useContext(UiStringsContext)
}

export { UiStringsProvider, useUiStrings }
