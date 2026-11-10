import { useMemo, type ReactNode } from 'react'

import { MenuStringsProvider } from '@afterlead/ui'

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
  return <MenuStringsProvider value={value}>{children}</MenuStringsProvider>
}
