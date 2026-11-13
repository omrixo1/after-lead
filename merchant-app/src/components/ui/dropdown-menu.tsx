import { useMemo, type ReactNode } from 'react'

import { MenuStringsProvider, UiStringsProvider } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  RowActions,
  ROW_ACTIONS_COLUMN_CLASS,
} from '@afterlead/ui'

export function AppMenuStrings({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const value = useMemo(
    () => ({ search: t('uiChrome.menu.search'), noResults: t('uiChrome.menu.noResults') }),
    [t],
  )
  const kit = useMemo(
    () => ({
      help: t('uiChrome.kit.help'),
      moreActions: t('uiChrome.kit.moreActions'),
      breadcrumb: t('uiChrome.kit.breadcrumb'),
      columns: t('uiChrome.kit.columns'),
      resetColumns: t('uiChrome.kit.resetColumns'),
      emptyColumn: t('uiChrome.kit.emptyColumn'),
    }),
    [t],
  )
  return (
    <MenuStringsProvider value={value}>
      <UiStringsProvider value={kit}>{children}</UiStringsProvider>
    </MenuStringsProvider>
  )
}
